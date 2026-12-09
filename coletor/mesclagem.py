import copy
from datetime import datetime
from statistics import fmean

from coletor.consolidacao import VERSAO
from coletor.normalizacao import normalizar_empresa
from coletor.tempo import de_iso, hora_cheia, para_iso
from coletor.tipos import Json

CAMPOS_DESCRITIVOS = (
    "navio",
    "bandeira",
    "comprimento_m",
    "agencia",
    "operador",
    "cais",
    "terminal",
    "berco",
)


CAMPOS_EMPRESA = ("agencia", "operador")


def _horas_entre(inicio: str | None, fim: str | None) -> float | None:
    if inicio is None or fim is None:
        return None
    horas = (de_iso(fim) - de_iso(inicio)).total_seconds() / 3600
    return round(horas, 1) if horas >= 0 else None


def _visita_nova(navio: Json, agora_iso: str) -> Json:
    return {
        "duv": navio["duv"],
        "navio": None,
        "bandeira": None,
        "comprimento_m": None,
        "agencia": None,
        "operador": None,
        "cais": None,
        "terminal": None,
        "berco": None,
        "cargas": [],
        "visto_primeiro_em": agora_iso,
        "visto_ultimo_em": agora_iso,
        "eta": None,
        "chegou_barra": None,
        "atracou": None,
        "desatracou": None,
        "progresso_max_pct": None,
        "situacao_atual": navio["situacao"],
        "espera_barra_h": None,
        "tempo_atracado_h": None,
    }


def _atualizar_visita(visita: Json, navio: Json, agora_iso: str) -> None:
    for campo in CAMPOS_DESCRITIVOS:
        if navio.get(campo) is not None:
            visita[campo] = navio[campo]
    if navio.get("cargas"):
        visita["cargas"] = copy.deepcopy(navio["cargas"])
    situacao = navio["situacao"]
    if navio.get("eta") and (situacao == "esperado" or visita["eta"] is None):
        visita["eta"] = navio["eta"]
    if visita["chegou_barra"] is None:
        visita["chegou_barra"] = navio.get("chegada_barra") or (
            agora_iso if situacao == "na_barra" else None
        )
    if situacao == "atracado":
        if visita["atracou"] is None:
            visita["atracou"] = navio.get("atracou_em") or agora_iso
        visita["desatracou"] = None
    progresso = navio.get("progresso_pct")
    if progresso is not None:
        atual = visita["progresso_max_pct"]
        visita["progresso_max_pct"] = progresso if atual is None else max(atual, progresso)
    visita["situacao_atual"] = situacao
    visita["visto_ultimo_em"] = agora_iso


def _recalcular(visita: Json) -> None:
    visita["espera_barra_h"] = _horas_entre(visita["chegou_barra"], visita["atracou"])
    visita["tempo_atracado_h"] = _horas_entre(visita["atracou"], visita["desatracou"])


def mesclar_visitas(
    arquivos: dict[str, Json],
    navios: list[Json],
    agora: datetime,
    situacoes_confiaveis: set[str],
) -> dict[str, Json]:
    resultado = copy.deepcopy(arquivos)
    for arquivo in resultado.values():
        for visita in arquivo["visitas"]:
            for campo in CAMPOS_EMPRESA:
                visita[campo] = normalizar_empresa(visita.get(campo))
    agora_iso = para_iso(agora)
    mes_atual = agora.strftime("%Y-%m")
    indice = {
        visita["duv"]: visita for arquivo in resultado.values() for visita in arquivo["visitas"]
    }
    presentes: set[str] = set()
    for navio in navios:
        chave = str(navio["duv"])
        presentes.add(chave)
        visita = indice.get(chave)
        if visita is None:
            visita = _visita_nova(navio, agora_iso)
            novo_arquivo: Json = {"versao": VERSAO, "mes": mes_atual, "visitas": []}
            arquivo = resultado.setdefault(mes_atual, novo_arquivo)
            arquivo["visitas"].append(visita)
            indice[chave] = visita
        _atualizar_visita(visita, navio, agora_iso)
    for chave, visita in indice.items():
        situacao = visita["situacao_atual"]
        if chave in presentes or situacao not in situacoes_confiaveis:
            continue
        if situacao == "atracado":
            visita["desatracou"] = agora_iso
            visita["situacao_atual"] = "desatracado"
        else:
            visita["situacao_atual"] = "ausente"
    for arquivo in resultado.values():
        for visita in arquivo["visitas"]:
            _recalcular(visita)
        arquivo["visitas"].sort(key=lambda v: (v["visto_primeiro_em"], v["duv"]))
    return resultado


def registrar_hora(arquivo: Json | None, agora: datetime, bercos: list[Json]) -> Json:
    mes = agora.strftime("%Y-%m")
    vazio: Json = {"versao": VERSAO, "mes": mes, "horas": []}
    resultado: Json = copy.deepcopy(arquivo) if arquivo else vazio
    hora = para_iso(hora_cheia(agora))
    if any(entrada["hora"] == hora for entrada in resultado["horas"]):
        return resultado
    resultado["horas"].append(
        {"hora": hora, "bercos": {berco["codigo"]: berco["status"] for berco in bercos}}
    )
    resultado["horas"].sort(key=lambda entrada: entrada["hora"])
    return resultado


def _arredondar(valor: float) -> int | float:
    arredondado = round(valor, 1)
    return int(arredondado) if arredondado.is_integer() else arredondado


def _ocupacao(horas: list[Json], dia: str) -> int | float | None:
    percentuais = [
        100
        * sum(1 for status in entrada["bercos"].values() if status == "atracado")
        / len(entrada["bercos"])
        for entrada in horas
        if entrada["hora"].startswith(dia) and entrada["bercos"]
    ]
    return _arredondar(fmean(percentuais)) if percentuais else None


def _toneladas(visitas: list[Json]) -> tuple[Json, Json, Json]:
    por_mercadoria: Json = {}
    por_terminal: Json = {}
    por_sentido: Json = {}
    for visita in visitas:
        for carga in visita["cargas"]:
            quantidade = carga.get("quantidade")
            if carga.get("unidade") != "t" or quantidade is None:
                continue
            mercadoria = carga.get("mercadoria") or "Não informada"
            terminal = visita.get("terminal") or "Outros"
            sentido = carga.get("operacao") or "indefinido"
            por_mercadoria[mercadoria] = por_mercadoria.get(mercadoria, 0) + quantidade
            por_terminal[terminal] = por_terminal.get(terminal, 0) + quantidade
            por_sentido[sentido] = por_sentido.get(sentido, 0) + quantidade
    return por_mercadoria, por_terminal, por_sentido


def atualizar_diario(
    arquivo: Json | None,
    agora: datetime,
    navios: list[Json],
    visitas: list[Json],
    horas: list[Json],
) -> Json:
    ano = agora.year
    vazio: Json = {"versao": VERSAO, "ano": ano, "dias": []}
    resultado: Json = copy.deepcopy(arquivo) if arquivo else vazio
    dia = agora.date().isoformat()
    anterior: Json = next((item for item in resultado["dias"] if item["dia"] == dia), {})
    contagem = {
        situacao: sum(1 for navio in navios if navio["situacao"] == situacao)
        for situacao in ("atracado", "na_barra", "esperado")
    }
    atracadas_no_dia = [v for v in visitas if (v["atracou"] or "").startswith(dia)]
    esperas = [v["espera_barra_h"] for v in atracadas_no_dia if v["espera_barra_h"] is not None]
    por_mercadoria, por_terminal, por_sentido = _toneladas(atracadas_no_dia)
    linha = {
        "dia": dia,
        "atracados_max": max(anterior.get("atracados_max", 0), contagem["atracado"]),
        "na_barra_max": max(anterior.get("na_barra_max", 0), contagem["na_barra"]),
        "esperados_max": max(anterior.get("esperados_max", 0), contagem["esperado"]),
        "atracacoes": len(atracadas_no_dia),
        "desatracacoes": sum(1 for v in visitas if (v["desatracou"] or "").startswith(dia)),
        "espera_media_barra_h": _arredondar(fmean(esperas)) if esperas else None,
        "ocupacao_bercos_pct": _ocupacao(horas, dia),
        "toneladas_por_mercadoria": por_mercadoria,
        "toneladas_por_terminal": por_terminal,
        "por_sentido": por_sentido,
    }
    resultado["dias"] = sorted(
        [item for item in resultado["dias"] if item["dia"] != dia] + [linha],
        key=lambda item: item["dia"],
    )
    return resultado
