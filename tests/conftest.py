from collections.abc import Callable
from datetime import datetime
from pathlib import Path

import httpx
import pytest

from coletor.fontes import criar_cliente
from coletor.tempo import FUSO

AMOSTRAS = Path(__file__).parent / "amostras"
AGORA = datetime(2026, 12, 9, 10, 30, tzinfo=FUSO)

ARQUIVOS_DAS_AMOSTRAS = {
    "atracados": "atracado.html",
    "barra": "barra.html",
    "esperados": "esperado.html",
    "lineup": "lineup.html",
    "bercos_agora": "painel.json",
    "bercos_agenda": "agenda.json",
}
CHAVES_DAS_URLS = {
    "operacao=Atracado": "atracados",
    "operacao=Na_Barra": "barra",
    "operacao=esperado": "esperados",
    "sgp/Lineup": "lineup",
    "PainelOperacionalBercos_Site": "bercos_agora",
    "DisponibilidadeBercosWeb": "bercos_agenda",
}

Resposta = bytes | httpx.Response | Callable[[httpx.Request], httpx.Response]


def ler_amostra(nome: str) -> bytes:
    return (AMOSTRAS / nome).read_bytes()


class Servidor:
    def __init__(self) -> None:
        self.respostas: dict[str, Resposta] = {
            fonte: ler_amostra(arquivo) for fonte, arquivo in ARQUIVOS_DAS_AMOSTRAS.items()
        }
        self.pedidos: list[httpx.Request] = []

    def __call__(self, pedido: httpx.Request) -> httpx.Response:
        self.pedidos.append(pedido)
        url = str(pedido.url)
        fonte = next(id_ for trecho, id_ in CHAVES_DAS_URLS.items() if trecho in url)
        resposta = self.respostas[fonte]
        if isinstance(resposta, bytes):
            return httpx.Response(200, content=resposta)
        if isinstance(resposta, httpx.Response):
            return resposta
        return resposta(pedido)

    def pedidos_da_fonte(self, fonte: str) -> list[httpx.Request]:
        trecho = next(t for t, id_ in CHAVES_DAS_URLS.items() if id_ == fonte)
        return [p for p in self.pedidos if trecho in str(p.url)]


@pytest.fixture
def servidor() -> Servidor:
    return Servidor()


@pytest.fixture
def cliente(servidor: Servidor) -> httpx.Client:
    return criar_cliente(httpx.MockTransport(servidor))


@pytest.fixture
def raiz_dados(tmp_path: Path) -> Path:
    return tmp_path / "dados"


def sem_pausa(_: float) -> None:
    return None
