import httpx
import pytest

from coletor import fontes
from coletor.fontes import (
    FONTES,
    LIMITE_BYTES,
    STATUS_FALHOU,
    STATUS_LAYOUT_MUDOU,
    STATUS_OK,
    baixar,
    coletar_fonte,
    coletar_todas,
    criar_cliente,
    decodificar,
)
from coletor.tipos import FonteIndisponivel, LayoutMudou
from tests.conftest import AGORA, Servidor, ler_amostra, sem_pausa


def fonte(id_: str) -> fontes.Fonte:
    return next(f for f in FONTES if f.id == id_)


def test_coleta_todas_as_fontes_das_amostras(cliente: httpx.Client) -> None:
    resultados = coletar_todas(cliente, AGORA, sem_pausa)
    assert {r.status for r in resultados.values()} == {STATUS_OK}
    assert len(resultados["atracados"].dados.navios) == 6
    assert len(resultados["lineup"].dados) == 30
    assert len(resultados["bercos_agora"].dados) == 18
    assert len(resultados["bercos_agenda"].dados) == 21


def test_pedidos_levam_user_agent_e_data_da_agenda(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    coletar_todas(cliente, AGORA, sem_pausa)
    assert all(
        "porto-vitoria-dashboard-coletor" in p.headers["user-agent"] for p in servidor.pedidos
    )
    assert "data=2026-12-09" in str(servidor.pedidos_da_fonte("bercos_agenda")[0].url)


def test_pedido_da_agenda_cobre_trinta_dias(cliente: httpx.Client, servidor: Servidor) -> None:
    coletar_todas(cliente, AGORA, sem_pausa)
    url = str(servidor.pedidos_da_fonte("bercos_agenda")[0].url)
    assert fontes.DIAS_AGENDA == 30
    assert "dias=30&" in url
    assert "dias=7&" not in url


@pytest.mark.parametrize("codigo", [403, 404, 500, 503])
def test_erro_http_marca_falhou_apos_duas_tentativas(
    cliente: httpx.Client, servidor: Servidor, codigo: int
) -> None:
    servidor.respostas["lineup"] = httpx.Response(codigo)
    resultado = coletar_fonte(cliente, fonte("lineup"), AGORA, sem_pausa)
    assert resultado.status == STATUS_FALHOU
    assert len(servidor.pedidos_da_fonte("lineup")) == 2


def test_segunda_tentativa_recupera(cliente: httpx.Client, servidor: Servidor) -> None:
    chamadas: list[int] = []
    corpo = ler_amostra("painel.json")

    def instavel(_: httpx.Request) -> httpx.Response:
        chamadas.append(1)
        return httpx.Response(500) if len(chamadas) == 1 else httpx.Response(200, content=corpo)

    servidor.respostas["bercos_agora"] = instavel
    assert coletar_fonte(cliente, fonte("bercos_agora"), AGORA, sem_pausa).status == STATUS_OK
    assert len(chamadas) == 2


def test_timeout_marca_falhou(cliente: httpx.Client, servidor: Servidor) -> None:
    def estourar(pedido: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("lento", request=pedido)

    servidor.respostas["barra"] = estourar
    assert coletar_fonte(cliente, fonte("barra"), AGORA, sem_pausa).status == STATUS_FALHOU


def test_redirecionamento_e_recusado(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["barra"] = httpx.Response(302, headers={"location": "http://interno/"})
    resultado = coletar_fonte(cliente, fonte("barra"), AGORA, sem_pausa)
    assert resultado.status == STATUS_FALHOU
    assert all("interno" not in str(p.url) for p in servidor.pedidos)


def test_resposta_acima_do_limite_e_recusada(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["lineup"] = b"x" * (LIMITE_BYTES + 1)
    assert coletar_fonte(cliente, fonte("lineup"), AGORA, sem_pausa).status == STATUS_FALHOU


def test_content_length_acima_do_limite_e_recusado(
    cliente: httpx.Client, servidor: Servidor
) -> None:
    servidor.respostas["lineup"] = httpx.Response(
        200, content=b"x", headers={"content-length": str(LIMITE_BYTES + 1)}
    )
    assert coletar_fonte(cliente, fonte("lineup"), AGORA, sem_pausa).status == STATUS_FALHOU


def test_resposta_vazia_marca_falhou(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["lineup"] = httpx.Response(200, content=b"")
    assert coletar_fonte(cliente, fonte("lineup"), AGORA, sem_pausa).status == STATUS_FALHOU


def test_json_invalido_marca_layout_mudou(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["bercos_agora"] = b"<html>erro</html>"
    resultado = coletar_fonte(cliente, fonte("bercos_agora"), AGORA, sem_pausa)
    assert resultado.status == STATUS_LAYOUT_MUDOU
    assert resultado.dados is None


def test_html_adulterado_marca_layout_mudou(cliente: httpx.Client, servidor: Servidor) -> None:
    html = ler_amostra("atracado.html").replace(b"NAVIO", b"SHIP")
    servidor.respostas["atracados"] = html
    assert (
        coletar_fonte(cliente, fonte("atracados"), AGORA, sem_pausa).status == STATUS_LAYOUT_MUDOU
    )


def test_uma_fonte_falha_e_as_outras_seguem(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["lineup"] = httpx.Response(500)
    resultados = coletar_todas(cliente, AGORA, sem_pausa)
    assert resultados["lineup"].status == STATUS_FALHOU
    assert resultados["atracados"].status == STATUS_OK


def test_pausa_entre_tentativas_e_chamada(cliente: httpx.Client, servidor: Servidor) -> None:
    servidor.respostas["lineup"] = httpx.Response(500)
    pausas: list[float] = []
    with pytest.raises(FonteIndisponivel):
        baixar(cliente, "https://service.vports.com.br/online/sgp/Lineup/", pausas.append)
    assert pausas == [fontes.PAUSA_ENTRE_TENTATIVAS]


def test_decodificacao_invalida_vira_layout_mudou_sem_cair_para_latin1() -> None:
    with pytest.raises(LayoutMudou):
        decodificar("Macaé".encode("iso-8859-1"), "utf-8")
    assert decodificar("Macaé".encode(), "utf-8") == "Macaé"
    assert decodificar("Macaé".encode("iso-8859-1"), "iso-8859-1") == "Macaé"


def test_cliente_nao_segue_redirect() -> None:
    with criar_cliente() as real:
        assert real.follow_redirects is False
        assert real.timeout.read == fontes.TIMEOUT_SEGUNDOS
