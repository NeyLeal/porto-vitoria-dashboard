from datetime import UTC, datetime

from coletor.tempo import (
    FUSO,
    agora,
    data_br_para_iso,
    data_servidor_para_iso,
    datas_br_para_iso,
    de_iso,
    hora_cheia,
    para_iso,
)


def test_datas_saem_em_iso_com_fuso_de_brasilia() -> None:
    assert data_br_para_iso("09/12/2026  \xa007:25") == "2026-12-09T07:25:00-03:00"
    assert data_br_para_iso("09/12/2026 | 07:25") == "2026-12-09T07:25:00-03:00"
    assert data_br_para_iso("09/12/2026 10:11:01") == "2026-12-09T10:11:01-03:00"
    assert data_servidor_para_iso("2026-12-09 07:00") == "2026-12-09T07:00:00-03:00"
    assert data_servidor_para_iso("2026-12-09 07:00:30") == "2026-12-09T07:00:30-03:00"


def test_datas_invalidas_ou_ausentes_viram_nulo() -> None:
    assert data_br_para_iso(None) is None
    assert data_br_para_iso("-") is None
    assert data_br_para_iso("31/02/2026 10:00") is None
    assert data_servidor_para_iso(None) is None
    assert data_servidor_para_iso("sem data") is None
    assert data_servidor_para_iso("2026-13-45 10:00") is None


def test_varias_datas_em_um_texto() -> None:
    texto = "09/12/2026 | 07:25 |  | 10/12/2026 | 05:00"
    assert datas_br_para_iso(texto) == ["2026-12-09T07:25:00-03:00", "2026-12-10T05:00:00-03:00"]


def test_agora_e_hora_cheia_e_conversoes() -> None:
    assert agora().utcoffset() == FUSO.utcoffset(None)
    momento = datetime(2026, 12, 9, 13, 45, 12, 500, tzinfo=UTC)
    assert para_iso(momento) == "2026-12-09T10:45:12-03:00"
    assert para_iso(hora_cheia(de_iso("2026-12-09T10:45:12-03:00"))) == "2026-12-09T10:00:00-03:00"
