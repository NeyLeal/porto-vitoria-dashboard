from datetime import timedelta
from pathlib import Path

import httpx
import pytest

from coletor import executar as modulo
from coletor.armazenamento import carregar
from coletor.executar import executar, principal
from tests.conftest import AGORA, Servidor, sem_pausa
from tests.contrato import (
    validar_agora,
    validar_bercos,
    validar_coleta,
    validar_diario,
    validar_indice,
    validar_visitas,
)


def arquivos(raiz: Path) -> dict[str, bytes]:
    return {
        p.relative_to(raiz).as_posix(): p.read_bytes()
        for p in sorted(raiz.rglob("*"))
        if p.is_file()
    }


def rodar(raiz: Path, cliente: httpx.Client, agora=AGORA, **kw) -> int:
    return executar(raiz, cliente, agora, pausa=sem_pausa, **kw)


def test_primeira_coleta_cria_todos_os_arquivos_do_contrato(
    raiz_dados: Path, cliente: httpx.Client
) -> None:
    assert rodar(raiz_dados, cliente) == 0
    estado = carregar(raiz_dados)
    assert estado.agora and estado.coleta and estado.indice
    validar_agora(estado.agora)
    validar_coleta(estado.coleta)
    validar_indice(estado.indice)
    for arquivo in estado.visitas.values():
        validar_visitas(arquivo)
    for arquivo in estado.bercos.values():
        validar_bercos(arquivo)
    for arquivo in estado.diario.values():
        validar_diario(arquivo)
    assert estado.indice["visitas"] == ["2026-12"]
    assert estado.indice["diario"] == [2026]
    assert len(estado.visitas["2026-12"]["visitas"]) == 30


def test_nomes_de_arquivo_nao_dependem_de_dados_externos(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    html = servidor.respostas["atracados"]
    assert isinstance(html, bytes)
    servidor.respostas["atracados"] = html.replace(b"528472026", b"../../x/..")
    rodar(raiz_dados, cliente)
    nomes = set(arquivos(raiz_dados))
    assert all(".." not in n for n in nomes)
    assert nomes == {
        "agora.json",
        "coleta.json",
        "indice.json",
        "visitas/2026-12.json",
        "bercos/2026-12.json",
        "diario/2026.json",
    }


def test_reexecucao_na_mesma_hora_nao_altera_nada(
    raiz_dados: Path, cliente: httpx.Client, capsys: pytest.CaptureFixture[str]
) -> None:
    rodar(raiz_dados, cliente)
    antes = arquivos(raiz_dados)
    capsys.readouterr()
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=10)) == 0
    assert arquivos(raiz_dados) == antes
    assert "sem mudanças" in capsys.readouterr().out


def test_hora_seguinte_so_acrescenta_a_hora_de_bercos(
    raiz_dados: Path, cliente: httpx.Client
) -> None:
    rodar(raiz_dados, cliente)
    rodar(raiz_dados, cliente, AGORA + timedelta(hours=1))
    horas = carregar(raiz_dados).bercos["2026-12"]["horas"]
    assert [h["hora"] for h in horas] == ["2026-12-09T10:00:00-03:00", "2026-12-09T11:00:00-03:00"]


def test_falha_parcial_retorna_codigo_um_e_mantem_dados(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    rodar(raiz_dados, cliente)
    antes = carregar(raiz_dados)
    servidor.respostas["lineup"] = httpx.Response(500)
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=30)) == 1
    depois = carregar(raiz_dados)
    assert depois.agora and antes.agora
    assert depois.agora["navios"] == antes.agora["navios"]
    assert depois.agora["fontes"]["lineup"] == "falhou"
    assert depois.coleta and depois.coleta["fontes"]["lineup"]["falhas_seguidas"] == 1
    assert (
        depois.coleta["fontes"]["lineup"]["ultimo_ok"]
        == antes.coleta["fontes"]["lineup"]["ultimo_ok"]
    )
    assert depois.coleta["fontes"]["atracados"]["falhas_seguidas"] == 0


def test_layout_mudou_registra_status_e_preserva_ultimo_bom(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    rodar(raiz_dados, cliente)
    antes = carregar(raiz_dados)
    servidor.respostas["atracados"] = b"<html>novo layout</html>"
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=30)) == 1
    depois = carregar(raiz_dados)
    assert depois.agora["fontes"]["atracados"] == "layout_mudou"
    assert depois.agora["resumo"]["atracados"] == antes.agora["resumo"]["atracados"]
    assert len(depois.visitas["2026-12"]["visitas"]) == len(antes.visitas["2026-12"]["visitas"])


def test_todas_as_fontes_fora_do_ar_nao_apagam_dados(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    rodar(raiz_dados, cliente)
    antes = carregar(raiz_dados)
    for fonte in list(servidor.respostas):
        servidor.respostas[fonte] = httpx.Response(503)
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=30)) == 1
    depois = carregar(raiz_dados)
    assert depois.agora["navios"] == antes.agora["navios"]
    assert depois.agora["bercos"] == antes.agora["bercos"]
    assert len(depois.visitas["2026-12"]["visitas"]) == len(antes.visitas["2026-12"]["visitas"])


def test_primeira_coleta_com_tudo_fora_do_ar_gera_estrutura_vazia_valida(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    for fonte in list(servidor.respostas):
        servidor.respostas[fonte] = httpx.Response(500)
    assert rodar(raiz_dados, cliente) == 1
    estado = carregar(raiz_dados)
    validar_agora(estado.agora)
    assert estado.agora["navios"] == []


def test_arquivo_corrompido_retorna_codigo_dois_sem_sobrescrever(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor, capsys: pytest.CaptureFixture[str]
) -> None:
    raiz_dados.mkdir()
    (raiz_dados / "agora.json").write_text("{quebrado")
    assert rodar(raiz_dados, cliente) == 2
    assert (raiz_dados / "agora.json").read_text() == "{quebrado"
    assert servidor.pedidos == []
    assert "erro" in capsys.readouterr().err


def test_intervalo_minimo_e_respeitado(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    rodar(raiz_dados, cliente)
    pedidos = len(servidor.pedidos)
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=10), respeitar_intervalo=True) == 0
    assert len(servidor.pedidos) == pedidos
    assert rodar(raiz_dados, cliente, AGORA + timedelta(minutes=31), respeitar_intervalo=True) == 0
    assert len(servidor.pedidos) > pedidos


def test_ultima_com_mudanca_so_avanca_com_mudanca_real(
    raiz_dados: Path, cliente: httpx.Client
) -> None:
    rodar(raiz_dados, cliente)
    primeira = carregar(raiz_dados).coleta["ultima_com_mudanca"]
    rodar(raiz_dados, cliente, AGORA + timedelta(minutes=10))
    assert carregar(raiz_dados).coleta["ultima_com_mudanca"] == primeira
    rodar(raiz_dados, cliente, AGORA + timedelta(hours=1))
    assert carregar(raiz_dados).coleta["ultima_com_mudanca"] != primeira


def test_navio_que_desaparece_do_atracado_registra_desatracacao(
    raiz_dados: Path, cliente: httpx.Client, servidor: Servidor
) -> None:
    rodar(raiz_dados, cliente)
    html = servidor.respostas["atracados"]
    assert isinstance(html, bytes)
    inicio = html.index(b"<tr valign='top'>", html.index(b"<tr valign='top'>") + 1)
    fim = html.index(b"<tr valign='top'>", inicio + 1)
    servidor.respostas["atracados"] = html[:inicio] + html[fim:]
    rodar(raiz_dados, cliente, AGORA + timedelta(hours=1))
    visitas = carregar(raiz_dados).visitas["2026-12"]["visitas"]
    assert sum(1 for v in visitas if v["situacao_atual"] == "desatracado") == 1
    assert sum(1 for v in visitas if v["desatracou"]) == 1


def test_principal_usa_pasta_informada(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, servidor: Servidor
) -> None:
    original = modulo.criar_cliente
    monkeypatch.setattr(modulo, "criar_cliente", lambda: original(httpx.MockTransport(servidor)))
    monkeypatch.setattr(modulo, "agora_atual", lambda: AGORA)
    destino = tmp_path / "saida"
    assert principal(["--dados", str(destino)]) == 0
    assert (destino / "agora.json").is_file()
