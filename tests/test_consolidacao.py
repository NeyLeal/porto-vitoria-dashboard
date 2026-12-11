import copy
import json

import httpx

from coletor.consolidacao import montar_agora, montar_movimentacao, programacao_da_duv
from coletor.fontes import ResultadoFonte, coletar_todas
from coletor.parser_lineup import NavioLineup
from coletor.tipos import Json
from tests.conftest import AGORA, Servidor, ler_amostra, sem_pausa
from tests.contrato import validar_agora


def resultados(cliente: httpx.Client) -> dict[str, ResultadoFonte]:
    return coletar_todas(cliente, AGORA, sem_pausa)


def test_programacao_derivada_da_duv() -> None:
    assert programacao_da_duv("528472026") == "2026052847"
    assert programacao_da_duv("798") is None
    assert programacao_da_duv(None) is None


def test_agora_das_amostras_segue_o_contrato(cliente: httpx.Client) -> None:
    agora = montar_agora(resultados(cliente), None, AGORA)
    validar_agora(agora)
    assert agora["coletado_em"] == "2026-12-09T10:30:00-03:00"
    assert agora["fonte_atualizada_em"] == "2026-12-09T10:11:02-03:00"
    assert agora["resumo"]["atracados"] == 6
    assert agora["resumo"]["na_barra"] == 3
    assert agora["resumo"]["esperados"] == 21
    assert agora["resumo"]["bercos_disponiveis"] == 11
    assert len(agora["bercos"]) == 18
    assert len(agora["agenda_bercos"]) == 21
    assert agora["fontes"] == dict.fromkeys(agora["fontes"], "ok")


def test_agenda_com_eventos_alem_de_sete_dias_chega_ordenada_sem_corte(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    corpo = json.loads(ler_amostra("agenda.json"))
    modelo = corpo["eventos"][0]
    distantes = [
        {**modelo, "dt_inicio": "2026-12-25 08:00:00", "dt_fim": "2026-12-26 08:00:00"},
        {**modelo, "dt_inicio": "2026-12-20 08:00:00", "dt_fim": "2026-12-21 08:00:00"},
    ]
    corpo["eventos"] = [*corpo["eventos"], *distantes]
    servidor.respostas["bercos_agenda"] = json.dumps(corpo).encode()
    agora = montar_agora(resultados(cliente), None, AGORA)
    agenda = agora["agenda_bercos"]
    assert len(agenda) == 23
    assert any(e["inicio"].startswith("2026-12-25") for e in agenda)
    assert any(e["inicio"].startswith("2026-12-20") for e in agenda)
    assert agenda == sorted(agenda, key=lambda e: (e["berco"], e["inicio"], e["descricao"] or ""))
    validar_agora(agora)


def test_navios_sem_duplicidade_e_ordenados_por_situacao(cliente: httpx.Client) -> None:
    navios = montar_agora(resultados(cliente), None, AGORA)["navios"]
    chaves = [n["duv"] for n in navios]
    assert len(chaves) == len(set(chaves))
    ordem = [n["situacao"] for n in navios]
    assert ordem == sorted(ordem, key=["atracado", "na_barra", "esperado"].index)


def test_lineup_enriquece_navios_atracados(cliente: httpx.Client) -> None:
    navios = montar_agora(resultados(cliente), None, AGORA)["navios"]
    ethra = next(n for n in navios if n["duv"] == "577532026" or n["programacao"] == "2026057753")
    assert ethra["progresso_pct"] == 59.64
    assert ethra["saida_prevista"] == "2026-12-10T10:47:00-03:00"
    assert ethra["atracou_em"] == "2026-12-07T10:55:00-03:00"


def test_barra_antiga_com_mais_de_sessenta_dias_e_descartada(cliente: httpx.Client) -> None:
    navios = montar_agora(resultados(cliente), None, AGORA)["navios"]
    assert not any(
        n["situacao"] == "na_barra" and (n["chegada_barra"] or "") < "2026-10" for n in navios
    )


def test_lineup_fora_do_ar_mantem_campos_do_agora_anterior(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    anterior = montar_agora(resultados(cliente), None, AGORA)
    servidor.respostas["lineup"] = httpx.Response(500)
    novos = montar_agora(resultados(cliente), anterior, AGORA)
    validar_agora(novos)
    assert novos["fontes"]["lineup"] == "falhou"
    por_duv = {n["duv"]: n for n in anterior["navios"]}
    for navio in novos["navios"]:
        assert navio["progresso_pct"] == por_duv[navio["duv"]]["progresso_pct"]


def test_fonte_de_bercos_falha_mantem_lista_anterior(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    anterior = montar_agora(resultados(cliente), None, AGORA)
    servidor.respostas["bercos_agora"] = httpx.Response(500)
    servidor.respostas["bercos_agenda"] = b"{}"
    novos = montar_agora(resultados(cliente), anterior, AGORA)
    assert novos["bercos"] == anterior["bercos"]
    assert novos["agenda_bercos"] == anterior["agenda_bercos"]
    assert novos["fontes"]["bercos_agenda"] == "layout_mudou"


def test_fonte_pcn_com_falha_sem_anterior_gera_lista_vazia(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    servidor.respostas["esperados"] = httpx.Response(500)
    agora = montar_agora(resultados(cliente), None, AGORA)
    assert agora["resumo"]["esperados"] == 0
    assert agora["fontes"]["esperados"] == "falhou"


def test_fonte_pcn_com_falha_mantem_navios_anteriores(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    anterior = montar_agora(resultados(cliente), None, AGORA)
    servidor.respostas["esperados"] = httpx.Response(500)
    novos = montar_agora(resultados(cliente), copy.deepcopy(anterior), AGORA)
    assert novos["resumo"]["esperados"] == 21


def _linha(*cargas: Json) -> NavioLineup:
    return NavioLineup(secao="atracado", programacao="2026000001", navio="X", cargas=list(cargas))


def _carga(quantidade: float | None, pct: float | None, operador: str | None = None) -> Json:
    return {
        "operador": operador,
        "mercadoria": "Aço",
        "quantidade": quantidade,
        "progresso_pct": pct,
    }


def _pcn(*unidades: str | None) -> list[Json]:
    return [{"quantidade": 1, "unidade": unidade} for unidade in unidades]


def test_movimentacao_do_ethra_gold_da_amostra(cliente: httpx.Client) -> None:
    navios = montar_agora(resultados(cliente), None, AGORA)["navios"]
    ethra = next(n for n in navios if n["programacao"] == "2026057753")
    movimentacao = ethra["movimentacao"]
    assert movimentacao["total"] == 9664
    assert movimentacao["movimentado"] == 5764
    assert movimentacao["restante"] == 3900
    assert movimentacao["progresso_pct"] == 59.64
    assert movimentacao["cargas"][0]["movimentado"] == 5764
    assert ethra["progresso_pct"] == 59.64


def test_movimentacao_de_duas_cargas_soma_e_pondera() -> None:
    linha = _linha(_carga(1000, 50), _carga(3000, 10))
    resultado = montar_movimentacao(linha, _pcn("t", "t")) or {}
    assert resultado["total"] == 4000
    assert resultado["movimentado"] == 800
    assert resultado["restante"] == 3200
    assert resultado["progresso_pct"] == 20
    assert resultado["unidade"] == "t"


def test_movimentacao_carga_sem_percentual_sem_quantidade_e_acima_de_cem() -> None:
    linha = _linha(_carga(500, None), _carga(None, 40), _carga(200, 130), _carga(0, 50))
    resultado = montar_movimentacao(linha, _pcn("t")) or {}
    sem_percentual, sem_quantidade, acima, zerada = resultado["cargas"]
    assert sem_percentual["total"] == 500
    assert sem_percentual["movimentado"] is None
    assert sem_percentual["restante"] is None
    assert sem_quantidade["total"] is None
    assert sem_quantidade["progresso_pct"] == 40
    assert acima["movimentado"] == 200
    assert acima["restante"] == 0
    assert acima["progresso_pct"] == 100
    assert zerada["total"] is None
    assert resultado["total"] == 200
    assert resultado["movimentado"] == 200


def test_movimentacao_unidades_mistas_ficam_sem_unidade() -> None:
    linha = _linha(_carga(10, 50), _carga(20, 50))
    assert (montar_movimentacao(linha, _pcn("t", "un")) or {})["unidade"] is None
    assert (montar_movimentacao(linha, _pcn(None)) or {})["unidade"] is None


def test_movimentacao_sem_carga_valida_e_nula() -> None:
    assert montar_movimentacao(_linha(_carga(None, 50), _carga(10, None)), _pcn("t")) is None
    assert montar_movimentacao(_linha(), []) is None


def test_movimentacao_normaliza_operador() -> None:
    linha = _linha(_carga(10, 50, "MULTILIFT LOGISTICA LTDA 12.345.678/0001-90."))
    resultado = montar_movimentacao(linha, _pcn("t")) or {}
    assert resultado["cargas"][0]["operador"] == "MULTILIFT LOGISTICA LTDA"


def test_lineup_fora_do_ar_mantem_movimentacao_anterior(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    anterior = montar_agora(resultados(cliente), None, AGORA)
    servidor.respostas["lineup"] = httpx.Response(500)
    novos = montar_agora(resultados(cliente), anterior, AGORA)
    por_duv = {n["duv"]: n for n in anterior["navios"]}
    assert any(n["movimentacao"] is not None for n in novos["navios"])
    for navio in novos["navios"]:
        assert navio["movimentacao"] == por_duv[navio["duv"]]["movimentacao"]


def test_movimentacao_e_idempotente(cliente: httpx.Client) -> None:
    primeira = montar_agora(resultados(cliente), None, AGORA)
    segunda = montar_agora(resultados(cliente), None, AGORA)
    assert json.dumps(primeira, sort_keys=True) == json.dumps(segunda, sort_keys=True)
