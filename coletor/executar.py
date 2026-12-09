import argparse
import sys
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from pathlib import Path

import httpx

from coletor.armazenamento import (
    ArmazenamentoInvalido,
    Estado,
    arquivos_do_estado,
    carregar,
    gravar_alterados,
    sem_campos_volateis,
)
from coletor.consolidacao import SITUACAO_POR_FONTE, VERSAO, montar_agora
from coletor.fontes import FONTES, STATUS_OK, ResultadoFonte, coletar_todas, criar_cliente
from coletor.mesclagem import atualizar_diario, mesclar_visitas, registrar_hora
from coletor.tempo import agora as agora_atual
from coletor.tempo import de_iso, para_iso
from coletor.tipos import Json

INTERVALO_MINIMO = timedelta(minutes=30)
CODIGO_OK = 0
CODIGO_FONTE_COM_PROBLEMA = 1
CODIGO_ARMAZENAMENTO = 2


def _montar_coleta(
    resultados: dict[str, ResultadoFonte],
    anterior: Json | None,
    agora: datetime,
    mudou_conteudo: bool,
) -> Json:
    fontes_anteriores = (anterior or {}).get("fontes", {})
    fontes: Json = {}
    for fonte_id, resultado in resultados.items():
        antiga = fontes_anteriores.get(fonte_id, {})
        entrada: Json = {"status": resultado.status}
        if resultado.status == STATUS_OK:
            entrada["ultimo_ok"] = para_iso(agora)
            entrada["falhas_seguidas"] = 0
        else:
            entrada["ultimo_ok"] = antiga.get("ultimo_ok")
            entrada["falhas_seguidas"] = int(antiga.get("falhas_seguidas", 0)) + 1
        fontes[fonte_id] = entrada
    anterior_mudanca = (anterior or {}).get("ultima_com_mudanca")
    return {
        "versao": VERSAO,
        "ultima_coleta": para_iso(agora),
        "ultima_com_mudanca": para_iso(agora)
        if mudou_conteudo or not anterior_mudanca
        else anterior_mudanca,
        "fontes": fontes,
    }


def _indice(estado: Estado) -> Json:
    return {
        "versao": VERSAO,
        "visitas": sorted(estado.visitas),
        "bercos": sorted(estado.bercos),
        "diario": sorted(int(ano) for ano in estado.diario),
    }


def _intervalo_respeitado(estado: Estado, agora: datetime) -> bool:
    ultima = (estado.coleta or {}).get("ultima_coleta")
    if not ultima:
        return False
    return agora - de_iso(ultima) < INTERVALO_MINIMO


def _novo_estado(estado: Estado, resultados: dict[str, ResultadoFonte], agora: datetime) -> Estado:
    novo_agora = montar_agora(resultados, estado.agora, agora)
    confiaveis = {
        situacao
        for fonte, situacao in SITUACAO_POR_FONTE.items()
        if resultados[fonte].status == STATUS_OK
    }
    visitas = mesclar_visitas(estado.visitas, novo_agora["navios"], agora, confiaveis)
    bercos = dict(estado.bercos)
    mes = agora.strftime("%Y-%m")
    if resultados["bercos_agora"].status == STATUS_OK:
        bercos[mes] = registrar_hora(estado.bercos.get(mes), agora, novo_agora["bercos"])
    ano = str(agora.year)
    todas_visitas = [visita for arquivo in visitas.values() for visita in arquivo["visitas"]]
    diario = dict(estado.diario)
    diario[ano] = atualizar_diario(
        estado.diario.get(ano),
        agora,
        novo_agora["navios"],
        todas_visitas,
        bercos.get(mes, {}).get("horas", []),
    )
    novo = Estado(agora=novo_agora, visitas=visitas, bercos=bercos, diario=diario)
    novo.indice = _indice(novo)
    sem_coleta_antes = {k: v for k, v in arquivos_do_estado(estado).items() if k != "coleta.json"}
    sem_coleta_depois = {k: v for k, v in arquivos_do_estado(novo).items() if k != "coleta.json"}
    mudou = sem_campos_volateis(sem_coleta_antes) != sem_campos_volateis(sem_coleta_depois)
    lido = any(resultado.status == STATUS_OK for resultado in resultados.values())
    if lido and not mudou and estado.agora is not None:
        novo = Estado(
            agora={**estado.agora, "verificado_em": para_iso(agora)},
            visitas=estado.visitas,
            bercos=estado.bercos,
            diario=estado.diario,
            indice=estado.indice,
        )
    novo.coleta = _montar_coleta(resultados, estado.coleta, agora, mudou)
    return novo


def executar(
    raiz: Path,
    cliente: httpx.Client,
    agora: datetime,
    respeitar_intervalo: bool = False,
    pausa: Callable[[float], None] | None = None,
) -> int:
    try:
        estado = carregar(raiz)
    except ArmazenamentoInvalido as erro:
        print(f"erro: {erro}", file=sys.stderr)
        return CODIGO_ARMAZENAMENTO
    if respeitar_intervalo and _intervalo_respeitado(estado, agora):
        print("intervalo mínimo ainda não passou; nada a fazer")
        return CODIGO_OK
    resultados = (
        coletar_todas(cliente, agora, pausa) if pausa is not None else coletar_todas(cliente, agora)
    )
    novo = _novo_estado(estado, resultados, agora)
    antes = sem_campos_volateis(arquivos_do_estado(estado))
    depois_completo = arquivos_do_estado(novo)
    leu_fonte = any(resultado.status == STATUS_OK for resultado in resultados.values())
    if leu_fonte or sem_campos_volateis(depois_completo) != antes:
        alterados = gravar_alterados(raiz, depois_completo)
    else:
        alterados = []
    if alterados:
        print(f"arquivos gravados: {len(alterados)}")
    else:
        print("sem mudanças em dados/")
    problemas = [fonte.id for fonte in FONTES if resultados[fonte.id].status != STATUS_OK]
    if problemas:
        print(f"fontes com problema: {', '.join(problemas)}", file=sys.stderr)
        return CODIGO_FONTE_COM_PROBLEMA
    return CODIGO_OK


def principal(argumentos: Sequence[str] | None = None) -> int:
    analisador = argparse.ArgumentParser(prog="coletor")
    analisador.add_argument("--dados", type=Path, default=Path("dados"))
    analisador.add_argument("--respeitar-intervalo", action="store_true")
    opcoes = analisador.parse_args(argumentos)
    with criar_cliente() as cliente:
        return executar(opcoes.dados, cliente, agora_atual(), opcoes.respeitar_intervalo)
