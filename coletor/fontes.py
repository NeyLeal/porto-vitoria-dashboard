import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx

from coletor.parser_json import interpretar_agenda, interpretar_bercos_agora
from coletor.parser_lineup import interpretar_lineup
from coletor.parser_pcn import interpretar_pcn
from coletor.tipos import FonteIndisponivel, LayoutMudou

BASE = "https://service.vports.com.br/online"
USER_AGENT = (
    "porto-vitoria-dashboard-coletor/1.0 (+https://github.com/NeyLeal/porto-vitoria-dashboard)"
)
TIMEOUT_SEGUNDOS = 20.0
LIMITE_BYTES = 8 * 1024 * 1024
TENTATIVAS = 2
PAUSA_ENTRE_TENTATIVAS = 2.0
DIAS_AGENDA = 30

STATUS_OK = "ok"
STATUS_FALHOU = "falhou"
STATUS_LAYOUT_MUDOU = "layout_mudou"


@dataclass(frozen=True)
class Fonte:
    id: str
    url: Callable[[datetime], str]
    codificacao: str
    interpretar: Callable[[str], Any]


def _url_agenda(agora: datetime) -> str:
    return (
        f"{BASE}/sgp/DisponibilidadeBercosWeb/?action=getDados"
        f"&data={agora.date().isoformat()}&dias={DIAS_AGENDA}&tipo=dias&cais="
    )


FONTES: tuple[Fonte, ...] = (
    Fonte(
        "atracados",
        lambda _: f"{BASE}/pcn/pcn.php?operacao=Atracado",
        "utf-8",
        interpretar_pcn,
    ),
    Fonte(
        "barra",
        lambda _: f"{BASE}/pcn/pcn.php?operacao=Na_Barra",
        "utf-8",
        interpretar_pcn,
    ),
    Fonte(
        "esperados",
        lambda _: f"{BASE}/pcn/pcn.php?operacao=esperado",
        "utf-8",
        interpretar_pcn,
    ),
    Fonte("lineup", lambda _: f"{BASE}/sgp/Lineup/", "iso-8859-1", interpretar_lineup),
    Fonte(
        "bercos_agora",
        lambda _: f"{BASE}/sgp/PainelOperacionalBercos_Site/?action=getDados",
        "utf-8",
        interpretar_bercos_agora,
    ),
    Fonte("bercos_agenda", _url_agenda, "utf-8", interpretar_agenda),
)


@dataclass
class ResultadoFonte:
    id: str
    status: str
    dados: Any = None


def criar_cliente(transporte: httpx.BaseTransport | None = None) -> httpx.Client:
    return httpx.Client(
        headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/json"},
        timeout=httpx.Timeout(TIMEOUT_SEGUNDOS),
        follow_redirects=False,
        transport=transporte,
    )


def _baixar_uma_vez(cliente: httpx.Client, url: str) -> bytes:
    with cliente.stream("GET", url) as resposta:
        if resposta.is_redirect:
            raise FonteIndisponivel("redirecionamento recusado")
        if resposta.status_code != 200:
            raise FonteIndisponivel(f"HTTP {resposta.status_code}")
        anunciado = resposta.headers.get("content-length")
        if anunciado is not None and anunciado.isdigit() and int(anunciado) > LIMITE_BYTES:
            raise FonteIndisponivel("resposta maior que o limite")
        corpo = bytearray()
        for pedaco in resposta.iter_bytes():
            corpo.extend(pedaco)
            if len(corpo) > LIMITE_BYTES:
                raise FonteIndisponivel("resposta maior que o limite")
    if not corpo:
        raise FonteIndisponivel("resposta vazia")
    return bytes(corpo)


def baixar(cliente: httpx.Client, url: str, pausa: Callable[[float], None] = time.sleep) -> bytes:
    ultimo_erro: Exception | None = None
    for tentativa in range(TENTATIVAS):
        if tentativa:
            pausa(PAUSA_ENTRE_TENTATIVAS)
        try:
            return _baixar_uma_vez(cliente, url)
        except (httpx.HTTPError, FonteIndisponivel) as erro:
            ultimo_erro = erro
    raise FonteIndisponivel("falha após nova tentativa") from ultimo_erro


def decodificar(conteudo: bytes, codificacao: str) -> str:
    try:
        return conteudo.decode(codificacao)
    except UnicodeDecodeError as erro:
        raise LayoutMudou("codificação inválida") from erro


def coletar_fonte(
    cliente: httpx.Client,
    fonte: Fonte,
    agora: datetime,
    pausa: Callable[[float], None] = time.sleep,
) -> ResultadoFonte:
    try:
        conteudo = baixar(cliente, fonte.url(agora), pausa)
    except FonteIndisponivel:
        return ResultadoFonte(fonte.id, STATUS_FALHOU)
    try:
        dados = fonte.interpretar(decodificar(conteudo, fonte.codificacao))
    except (LayoutMudou, KeyError, IndexError, TypeError, ValueError, AttributeError):
        return ResultadoFonte(fonte.id, STATUS_LAYOUT_MUDOU)
    return ResultadoFonte(fonte.id, STATUS_OK, dados)


def coletar_todas(
    cliente: httpx.Client,
    agora: datetime,
    pausa: Callable[[float], None] = time.sleep,
) -> dict[str, ResultadoFonte]:
    return {fonte.id: coletar_fonte(cliente, fonte, agora, pausa) for fonte in FONTES}
