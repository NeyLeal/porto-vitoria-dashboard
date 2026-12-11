import html
import math
import re
import unicodedata

_TAGS = re.compile(r"<[^>]*>")
_ESPACOS = re.compile(r"\s+")
_QUANTIDADE = re.compile(r"^(-?\d+(?:[.,]\d+)*)\s*([A-Za-z]+)?$")
_MILHAR = re.compile(r"^-?\d{1,3}(\.\d{3})+$")
_SO_NUMERICO = re.compile(r"^[\d./\s-]+$")
_SUFIXO_NUMERICO = re.compile(r"\s+[\d./-]*\d[\d./-]*$")


def texto_limpo(bruto: str) -> str:
    sem_tags = _TAGS.sub("", bruto)
    return _ESPACOS.sub(" ", html.unescape(sem_tags).replace("\xa0", " ")).strip()


def ou_nulo(valor: str | None) -> str | None:
    if valor is None:
        return None
    limpo = _ESPACOS.sub(" ", valor.replace("\xa0", " ")).strip()
    if limpo in {"", "-", ".", "-/", "/"}:
        return None
    return limpo


def sem_ponto_final(valor: str | None) -> str | None:
    if valor is None:
        return None
    limpo = valor.strip()
    if limpo.endswith("."):
        limpo = limpo[:-1]
    return ou_nulo(limpo)


def normalizar_empresa(valor: str | None) -> str | None:
    limpo = ou_nulo(valor)
    if limpo is None or _SO_NUMERICO.match(limpo):
        return None
    anterior = None
    while limpo != anterior:
        anterior = limpo
        limpo = _SUFIXO_NUMERICO.sub("", limpo.rstrip(". "))
    return ou_nulo(limpo.rstrip(". "))


def numero(valor: str | None) -> int | float | None:
    limpo = ou_nulo(valor)
    if limpo is None:
        return None
    limpo = limpo.replace(".", "") if _MILHAR.match(limpo) else limpo.replace(",", ".")
    try:
        convertido = float(limpo)
    except ValueError:
        return None
    if not math.isfinite(convertido):
        return None
    return int(convertido) if convertido.is_integer() else convertido


def quantidade_e_unidade(valor: str) -> tuple[int | float | None, str | None]:
    limpo = ou_nulo(valor)
    if limpo is None:
        return None, None
    encontrado = _QUANTIDADE.match(limpo)
    if encontrado is None:
        return None, None
    unidade = encontrado.group(2)
    return numero(encontrado.group(1)), unidade.lower() if unidade else None


def sem_acentos(valor: str) -> str:
    decomposto = unicodedata.normalize("NFKD", valor)
    return "".join(c for c in decomposto if not unicodedata.combining(c)).lower()


def chave_nome(valor: str | None) -> str:
    if valor is None:
        return ""
    return _ESPACOS.sub(" ", sem_acentos(valor)).strip()


_TERMINAIS = (
    ("tvv", "TVV"),
    ("portocel", "Barra do Riacho/Portocel"),
    ("barra do riacho", "Barra do Riacho/Portocel"),
    ("tabr", "Barra do Riacho/Portocel"),
    ("paul", "Paul"),
    ("portmac", "Paul"),
    ("capuaba", "Capuaba"),
    ("cpvv", "CPVV"),
    ("companhia portuaria vila velha", "CPVV"),
    ("atalaia", "Atalaia"),
    ("prysmian", "Prysmian"),
    ("sao torquato", "São Torquato"),
    ("vitoria", "Vitória"),
)


def terminal_por_cais(cais: str | None) -> str:
    chave = chave_nome(cais)
    for trecho, terminal in _TERMINAIS:
        if trecho in chave:
            return terminal
    return "Outros"
