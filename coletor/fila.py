import argparse
import json
import math
import os
import re
import sys
import time
import unicodedata
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from coletor.consolidacao import montar_navios
from coletor.fontes import FONTES, STATUS_OK, ResultadoFonte, coletar_fonte, criar_cliente
from coletor.parser_pcn import PaginaPcn
from coletor.tempo import agora as agora_atual
from coletor.tempo import para_iso
from coletor.tipos import Json

VERSAO = 1
CAMINHO_DO_ENVIO = "/api/interno/fila"
FONTES_DA_FILA = ("barra", "esperados", "lineup")
SITUACOES = ("na_barra", "esperado")
OPERACOES = ("embarque", "desembarque")
STATUS_ENVIADO = "ok"
STATUS_FALHOU = "falhou"
LIMITE_BYTES = 1048576
MAXIMO_NAVIOS = 500
MAXIMO_CARGAS = 20
MAXIMO_TEXTO = 200
MAXIMO_COMPRIMENTO = 500
MAXIMO_QUANTIDADE = 1_000_000_000
TIMEOUT_SEGUNDOS = 20.0
TENTATIVAS = 2
PAUSA_ENTRE_TENTATIVAS = 3.0
NOME_DO_CACHE = "ultima.json"
CODIGO_OK = 0
CODIGO_CONFIGURACAO = 2
CODIGO_ENVIO = 3

CHAVES_RAIZ = frozenset({"versao", "gerado_em", "fontes", "navios"})
CHAVES_NAVIO = frozenset(
    {
        "navio",
        "situacao",
        "chegada_barra",
        "eta",
        "agencia",
        "operador",
        "terminal",
        "berco",
        "bandeira",
        "comprimento_m",
        "calado_chegada",
        "duv",
        "programacao",
        "cargas",
    }
)
CHAVES_CARGA = frozenset({"operacao", "mercadoria", "embalagem", "quantidade", "unidade"})
CAMPOS_TEXTO_NAVIO = (
    "navio",
    "agencia",
    "operador",
    "terminal",
    "berco",
    "bandeira",
    "calado_chegada",
    "duv",
    "programacao",
)
CAMPOS_DE_DATA = ("chegada_barra", "eta")
CAMPOS_DO_LINEUP = ("chegada_barra", "eta", "berco")

_DATA_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$")
_ESPACOS = re.compile(r"\s+")
_TOKEN = re.compile(r"^[\x21-\x7e]{1,512}$")

Pausa = Callable[[float], None]


class ConfiguracaoInvalida(Exception):
    pass


def _texto_seguro(valor: object) -> str | None:
    if not isinstance(valor, str):
        return None
    sem_formato = "".join(c for c in valor if unicodedata.category(c) != "Cf")
    limpo = "".join(" " if unicodedata.category(c) == "Cc" else c for c in sem_formato)
    compacto = _ESPACOS.sub(" ", limpo).strip()[:MAXIMO_TEXTO].strip()
    return compacto or None


def _numero_seguro(valor: object, maximo: float) -> int | float | None:
    if isinstance(valor, bool) or not isinstance(valor, int | float):
        return None
    if isinstance(valor, int):
        return valor if 0 <= valor <= maximo else None
    if not math.isfinite(valor) or valor < 0 or valor > maximo:
        return None
    return valor


def _data_valida(valor: object) -> bool:
    if not isinstance(valor, str) or not _DATA_ISO.match(valor):
        return False
    try:
        datetime.fromisoformat(valor)
    except ValueError:
        return False
    return True


def _data_segura(valor: object) -> str | None:
    return str(valor) if _data_valida(valor) else None


def _carga_da_fila(carga: Json) -> Json:
    operacao = carga.get("operacao")
    return {
        "operacao": operacao if operacao in OPERACOES else None,
        "mercadoria": _texto_seguro(carga.get("mercadoria")),
        "embalagem": _texto_seguro(carga.get("embalagem")),
        "quantidade": _numero_seguro(carga.get("quantidade"), MAXIMO_QUANTIDADE),
        "unidade": _texto_seguro(carga.get("unidade")),
    }


def _navio_da_fila(navio: Json) -> Json:
    resultado: Json = {"situacao": navio["situacao"]}
    for campo in CAMPOS_TEXTO_NAVIO:
        resultado[campo] = _texto_seguro(navio.get(campo))
    for campo in CAMPOS_DE_DATA:
        resultado[campo] = _data_segura(navio.get(campo))
    resultado["comprimento_m"] = _numero_seguro(navio.get("comprimento_m"), MAXIMO_COMPRIMENTO)
    resultado["cargas"] = [_carga_da_fila(c) for c in (navio.get("cargas") or [])[:MAXIMO_CARGAS]]
    return {campo: resultado[campo] for campo in sorted(CHAVES_NAVIO)}


def _texto_valido(valor: object) -> bool:
    if valor is None:
        return True
    return (
        isinstance(valor, str)
        and len(valor) <= MAXIMO_TEXTO
        and not any(unicodedata.category(c) in ("Cc", "Cf") for c in valor)
    )


def _numero_valido(valor: object, maximo: float) -> bool:
    return valor is None or _numero_seguro(valor, maximo) is not None


def _carga_valida(carga: object) -> bool:
    return (
        isinstance(carga, dict)
        and set(carga) == CHAVES_CARGA
        and (carga["operacao"] is None or carga["operacao"] in OPERACOES)
        and _texto_valido(carga["mercadoria"])
        and _texto_valido(carga["embalagem"])
        and _texto_valido(carga["unidade"])
        and _numero_valido(carga["quantidade"], MAXIMO_QUANTIDADE)
    )


def _navio_valido(navio: object) -> bool:
    if not isinstance(navio, dict) or set(navio) != CHAVES_NAVIO:
        return False
    cargas = navio["cargas"]
    return (
        navio["situacao"] in SITUACOES
        and all(_texto_valido(navio[campo]) for campo in CAMPOS_TEXTO_NAVIO)
        and all(navio[campo] is None or _data_valida(navio[campo]) for campo in CAMPOS_DE_DATA)
        and _numero_valido(navio["comprimento_m"], MAXIMO_COMPRIMENTO)
        and isinstance(cargas, list)
        and len(cargas) <= MAXIMO_CARGAS
        and all(_carga_valida(c) for c in cargas)
    )


def remessa_valida(remessa: object) -> bool:
    if not isinstance(remessa, dict) or set(remessa) != CHAVES_RAIZ:
        return False
    fontes = remessa["fontes"]
    navios = remessa["navios"]
    return (
        type(remessa["versao"]) is int
        and remessa["versao"] == VERSAO
        and _data_valida(remessa["gerado_em"])
        and isinstance(fontes, dict)
        and set(fontes) == set(FONTES_DA_FILA)
        and all(status in (STATUS_ENVIADO, STATUS_FALHOU) for status in fontes.values())
        and isinstance(navios, list)
        and len(navios) <= MAXIMO_NAVIOS
        and all(_navio_valido(navio) for navio in navios)
    )


def _chave_ordem(navio: Json) -> tuple[int, str, str]:
    momento = navio["chegada_barra"] or navio["eta"] or ""
    return SITUACOES.index(navio["situacao"]), momento, navio["duv"] or ""


def _completar_do_cache(navios: list[Json], anterior: Json) -> None:
    antigos = {n["duv"]: n for n in anterior["navios"] if n["duv"] is not None}
    for navio in navios:
        antigo = antigos.get(navio["duv"])
        if antigo is None or antigo["situacao"] != navio["situacao"]:
            continue
        for campo in CAMPOS_DO_LINEUP:
            if navio[campo] is None:
                navio[campo] = antigo[campo]


def _status_das_fontes(resultados: Mapping[str, ResultadoFonte]) -> dict[str, str]:
    return {
        fonte: STATUS_ENVIADO if resultados[fonte].status == STATUS_OK else STATUS_FALHOU
        for fonte in FONTES_DA_FILA
    }


def montar_remessa(
    resultados: Mapping[str, ResultadoFonte], anterior: Json | None, agora: datetime
) -> Json:
    status = _status_das_fontes(resultados)
    base = {
        "atracados": ResultadoFonte("atracados", STATUS_OK, PaginaPcn(None, [])),
        **{fonte: resultados[fonte] for fonte in FONTES_DA_FILA},
    }
    novos = [
        _navio_da_fila(navio)
        for navio in montar_navios(base, None, agora)
        if navio["situacao"] in SITUACOES
    ]
    if anterior is not None:
        if status["lineup"] == STATUS_FALHOU:
            _completar_do_cache(novos, anterior)
        falhas = {
            situacao
            for situacao, fonte in (("na_barra", "barra"), ("esperado", "esperados"))
            if status[fonte] == STATUS_FALHOU
        }
        novos.extend(n for n in anterior["navios"] if n["situacao"] in falhas)
    unicos: list[Json] = []
    vistos: set[str] = set()
    for navio in sorted(novos, key=_chave_ordem):
        duv = navio["duv"]
        if duv is not None:
            if duv in vistos:
                continue
            vistos.add(duv)
        unicos.append(navio)
    return {
        "versao": VERSAO,
        "gerado_em": para_iso(agora),
        "fontes": status,
        "navios": unicos[:MAXIMO_NAVIOS],
    }


def serializar(remessa: Json) -> bytes:
    navios = list(remessa["navios"])
    while True:
        corpo = json.dumps(
            {**remessa, "navios": navios},
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        ).encode("utf-8")
        if len(corpo) <= LIMITE_BYTES or not navios:
            return corpo
        navios.pop()


def ler_cache(pasta: Path) -> Json | None:
    try:
        with (pasta / NOME_DO_CACHE).open("rb") as arquivo:
            dados = arquivo.read(LIMITE_BYTES + 1)
        if len(dados) > LIMITE_BYTES:
            return None
        conteudo = json.loads(dados)
    except (OSError, ValueError, UnicodeError, RecursionError):
        return None
    return conteudo if remessa_valida(conteudo) else None


def gravar_cache(pasta: Path, corpo: bytes) -> None:
    pasta.mkdir(parents=True, exist_ok=True)
    temporario = pasta / f"{NOME_DO_CACHE}.tmp"
    temporario.write_bytes(corpo)
    temporario.replace(pasta / NOME_DO_CACHE)


def endereco_do_envio(base: str | None) -> str:
    if not base:
        raise ConfiguracaoInvalida("WORKER_URL não definida")
    try:
        partes = urlsplit(base)
        porta = partes.port
    except ValueError:
        raise ConfiguracaoInvalida("WORKER_URL inválida") from None
    valida = (
        partes.scheme == "https"
        and bool(partes.hostname)
        and partes.username is None
        and partes.password is None
        and not partes.query
        and not partes.fragment
        and partes.path in ("", "/")
        and (porta is None or porta > 0)
    )
    if not valida:
        raise ConfiguracaoInvalida(
            "WORKER_URL deve ser https, sem credenciais, caminho ou consulta"
        )
    return f"https://{partes.netloc}{CAMINHO_DO_ENVIO}"


def token_do_ambiente(valor: str | None) -> str:
    if not valor:
        raise ConfiguracaoInvalida("FILA_TOKEN não definido")
    if not _TOKEN.match(valor):
        raise ConfiguracaoInvalida("FILA_TOKEN em formato inválido")
    return valor


def enviar(
    cliente: httpx.Client,
    endereco: str,
    token: str,
    corpo: bytes,
    pausa: Pausa = time.sleep,
) -> str | None:
    cabecalhos = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    problema = "sem resposta"
    for tentativa in range(TENTATIVAS):
        if tentativa:
            pausa(PAUSA_ENTRE_TENTATIVAS)
        try:
            resposta = cliente.post(endereco, content=corpo, headers=cabecalhos)
        except httpx.HTTPError as erro:
            problema = f"falha de rede ({type(erro).__name__})"
            continue
        if 200 <= resposta.status_code < 300:
            return None
        problema = f"HTTP {resposta.status_code}"
        if resposta.status_code < 500:
            break
    return problema


def _cliente_de_envio(transporte: httpx.BaseTransport | None = None) -> httpx.Client:
    return httpx.Client(
        timeout=httpx.Timeout(TIMEOUT_SEGUNDOS),
        follow_redirects=False,
        transport=transporte,
    )


def executar(
    pasta_cache: Path,
    cliente_fontes: httpx.Client,
    cliente_envio: httpx.Client,
    agora: datetime,
    ambiente: Mapping[str, str],
    *,
    pausa: Pausa = time.sleep,
) -> int:
    try:
        endereco = endereco_do_envio(ambiente.get("WORKER_URL"))
        token = token_do_ambiente(ambiente.get("FILA_TOKEN"))
    except ConfiguracaoInvalida as erro:
        print(f"erro: {erro}", file=sys.stderr)
        return CODIGO_CONFIGURACAO
    resultados = {
        fonte.id: coletar_fonte(cliente_fontes, fonte, agora, pausa)
        for fonte in FONTES
        if fonte.id in FONTES_DA_FILA
    }
    remessa = montar_remessa(resultados, ler_cache(pasta_cache), agora)
    corpo = serializar(remessa)
    problema = enviar(cliente_envio, endereco, token, corpo, pausa)
    if problema is not None:
        print(f"erro: envio da fila falhou ({problema})", file=sys.stderr)
        return CODIGO_ENVIO
    gravar_cache(pasta_cache, corpo)
    falhas = [fonte for fonte, status in remessa["fontes"].items() if status == STATUS_FALHOU]
    print(f"fila enviada: {len(json.loads(corpo)['navios'])} navios")
    if falhas:
        print(f"fontes com problema: {', '.join(falhas)}", file=sys.stderr)
    return CODIGO_OK


def principal(argumentos: Sequence[str] | None = None) -> int:
    analisador = argparse.ArgumentParser(prog="coletor.fila")
    analisador.add_argument("--cache", type=Path, default=Path("fila-cache"))
    opcoes = analisador.parse_args(argumentos)
    with criar_cliente() as fontes, _cliente_de_envio() as envio:
        return executar(opcoes.cache, fontes, envio, agora_atual(), os.environ)


if __name__ == "__main__":
    sys.exit(principal())
