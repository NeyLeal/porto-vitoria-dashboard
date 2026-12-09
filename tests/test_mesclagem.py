from datetime import timedelta

from coletor.mesclagem import atualizar_diario, mesclar_visitas, registrar_hora
from coletor.tempo import para_iso
from tests.conftest import AGORA
from tests.contrato import validar_bercos, validar_diario, validar_visitas

TODAS = {"atracado", "na_barra", "esperado"}


def navio(duv: str = "100", situacao: str = "esperado", **extra: object) -> dict:
    base = {
        "duv": duv,
        "situacao": situacao,
        "navio": "TESTE",
        "bandeira": None,
        "comprimento_m": None,
        "agencia": None,
        "operador": None,
        "cais": None,
        "terminal": "TVV",
        "berco": None,
        "cargas": [],
        "eta": None,
        "chegada_barra": None,
        "atracou_em": None,
        "progresso_pct": None,
    }
    return base | extra


def test_ciclo_de_vida_registra_marcos_e_horas() -> None:
    t0 = AGORA
    arquivos = mesclar_visitas({}, [navio(eta="2026-12-09T20:00:00-03:00")], t0, TODAS)
    t1 = t0 + timedelta(hours=2)
    arquivos = mesclar_visitas(arquivos, [navio(situacao="na_barra")], t1, TODAS)
    t2 = t0 + timedelta(hours=5)
    arquivos = mesclar_visitas(arquivos, [navio(situacao="atracado", progresso_pct=10)], t2, TODAS)
    t3 = t0 + timedelta(hours=30)
    arquivos = mesclar_visitas(arquivos, [navio(situacao="atracado", progresso_pct=5)], t3, TODAS)
    arquivos = mesclar_visitas(arquivos, [], t3 + timedelta(hours=1), TODAS)
    (arquivo,) = arquivos.values()
    validar_visitas(arquivo)
    (visita,) = arquivo["visitas"]
    assert visita["chegou_barra"] == para_iso(t1)
    assert visita["atracou"] == para_iso(t2)
    assert visita["desatracou"] == para_iso(t3 + timedelta(hours=1))
    assert visita["espera_barra_h"] == 3
    assert visita["tempo_atracado_h"] == 26
    assert visita["progresso_max_pct"] == 10
    assert visita["situacao_atual"] == "desatracado"
    assert visita["eta"] == "2026-12-09T20:00:00-03:00"


def test_marcos_nao_recuam_quando_navio_volta_a_aparecer() -> None:
    arquivos = mesclar_visitas({}, [navio(situacao="atracado")], AGORA, TODAS)
    primeiro = arquivos["2026-12"]["visitas"][0]["atracou"]
    depois = AGORA + timedelta(hours=1)
    arquivos = mesclar_visitas(arquivos, [], depois, TODAS)
    assert arquivos["2026-12"]["visitas"][0]["desatracou"] is not None
    arquivos = mesclar_visitas(
        arquivos, [navio(situacao="atracado")], depois + timedelta(hours=1), TODAS
    )
    visita = arquivos["2026-12"]["visitas"][0]
    assert visita["atracou"] == primeiro
    assert visita["desatracou"] is None


def test_fonte_nao_confiavel_nao_encerra_visita() -> None:
    arquivos = mesclar_visitas({}, [navio(situacao="atracado")], AGORA, TODAS)
    arquivos = mesclar_visitas(arquivos, [], AGORA + timedelta(hours=1), {"na_barra", "esperado"})
    visita = arquivos["2026-12"]["visitas"][0]
    assert visita["situacao_atual"] == "atracado"
    assert visita["desatracou"] is None


def test_esperado_que_some_vira_ausente() -> None:
    arquivos = mesclar_visitas({}, [navio()], AGORA, TODAS)
    arquivos = mesclar_visitas(arquivos, [], AGORA + timedelta(hours=1), TODAS)
    assert arquivos["2026-12"]["visitas"][0]["situacao_atual"] == "ausente"


def test_visita_em_mes_anterior_continua_no_arquivo_de_origem() -> None:
    arquivos = mesclar_visitas({}, [navio(situacao="atracado")], AGORA, TODAS)
    proximo_mes = AGORA + timedelta(days=30)
    arquivos = mesclar_visitas(arquivos, [navio(situacao="atracado")], proximo_mes, TODAS)
    assert list(arquivos) == ["2026-12"]
    assert len(arquivos["2026-12"]["visitas"]) == 1


def test_registrar_hora_grava_uma_vez_por_hora() -> None:
    bercos = [{"codigo": "101", "status": "atracado"}, {"codigo": "102", "status": "disponivel"}]
    arquivo = registrar_hora(None, AGORA, bercos)
    repetido = registrar_hora(arquivo, AGORA + timedelta(minutes=20), bercos)
    assert repetido == arquivo
    seguinte = registrar_hora(arquivo, AGORA + timedelta(hours=1), bercos)
    validar_bercos(seguinte)
    assert [h["hora"] for h in seguinte["horas"]] == [
        "2026-12-09T10:00:00-03:00",
        "2026-12-09T11:00:00-03:00",
    ]


def test_diario_acumula_maximos_e_calcula_ocupacao() -> None:
    horas = registrar_hora(
        None,
        AGORA,
        [{"codigo": "1", "status": "atracado"}, {"codigo": "2", "status": "disponivel"}],
    )["horas"]
    navios = [navio("1", "atracado"), navio("2", "atracado"), navio("3", "na_barra")]
    cargas = [
        {
            "operacao": "embarque",
            "mercadoria": "Soja",
            "quantidade": 100,
            "unidade": "t",
            "embalagem": None,
        }
    ]
    visitas = mesclar_visitas({}, [navio("1", "atracado", cargas=cargas)], AGORA, TODAS)["2026-12"][
        "visitas"
    ]
    diario = atualizar_diario(None, AGORA, navios, visitas, horas)
    diario = atualizar_diario(diario, AGORA, [navio("1", "atracado")], visitas, horas)
    validar_diario(diario)
    (dia,) = diario["dias"]
    assert dia["atracados_max"] == 2
    assert dia["na_barra_max"] == 1
    assert dia["atracacoes"] == 1
    assert dia["ocupacao_bercos_pct"] == 50
    assert dia["toneladas_por_mercadoria"] == {"Soja": 100}
    assert dia["toneladas_por_terminal"] == {"TVV": 100}
    assert dia["por_sentido"] == {"embarque": 100}
    assert dia["espera_media_barra_h"] is None
