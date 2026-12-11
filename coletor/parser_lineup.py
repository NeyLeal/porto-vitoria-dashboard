import re
from dataclasses import dataclass, field

from coletor.normalizacao import numero, ou_nulo, texto_limpo
from coletor.tempo import data_br_para_iso
from coletor.tipos import Json, LayoutMudou

_PADRAO = re.compile(
    r"<td>\s*(\d)\s*-\s*[^<]*</td>"
    r'|id="id_sc_field_([a-z_]+?)_(\d+)"\s*>(.{0,2000}?)</span>',
    re.IGNORECASE | re.DOTALL,
)
_SECOES = {"1": "atracado", "2": "na_barra", "3": "esperado"}
_CAMPOS_NAVIO = {
    "nr_programacao",
    "berco",
    "navio",
    "sit",
    "fundeio",
    "atracao",
    "desatracacao",
    "agencia",
}
_CAMPOS_CARGA = {"nome_operador", "ds_mercad", "programado", "progress_bar"}
_PERCENTUAL = re.compile(r"(\d+(?:[.,]\d+)?)\s*%")


@dataclass
class NavioLineup:
    secao: str
    programacao: str | None = None
    berco: str | None = None
    navio: str | None = None
    situacao_programacao: str | None = None
    fundeio: str | None = None
    atracacao: str | None = None
    desatracacao: str | None = None
    agencia: str | None = None
    cargas: list[Json] = field(default_factory=list)

    @property
    def progresso_pct(self) -> int | float | None:
        valores = [c["progresso_pct"] for c in self.cargas if c["progresso_pct"] is not None]
        return max(valores) if valores else None


def _progresso(valor: str) -> int | float | None:
    encontrado = _PERCENTUAL.search(valor)
    if encontrado is None:
        return None
    return numero(encontrado.group(1))


def interpretar_lineup(conteudo: str) -> list[NavioLineup]:
    if "LINEUP" not in conteudo.upper():
        raise LayoutMudou("título do lineup ausente")
    navios: list[NavioLineup] = []
    secao: str | None = None
    atual: NavioLineup | None = None
    cargas: dict[str, Json] = {}
    for encontrado in _PADRAO.finditer(conteudo):
        marcador, campo, indice, bruto = encontrado.groups()
        if marcador:
            secao = _SECOES.get(marcador)
            continue
        campo = campo.lower()
        valor = texto_limpo(bruto)
        if campo in _CAMPOS_NAVIO:
            if campo == "nr_programacao":
                if secao is None:
                    raise LayoutMudou("linha do lineup fora de uma seção")
                atual = NavioLineup(secao=secao)
                navios.append(atual)
                cargas = {}
            if atual is None:
                raise LayoutMudou("campo do navio antes da programação")
            _preencher_navio(atual, campo, valor)
        elif campo in _CAMPOS_CARGA:
            if atual is None:
                raise LayoutMudou("carga antes da programação")
            carga = cargas.get(indice)
            if carga is None:
                carga = {
                    "operador": None,
                    "mercadoria": None,
                    "quantidade": None,
                    "progresso_pct": None,
                }
                cargas[indice] = carga
                atual.cargas.append(carga)
            _preencher_carga(carga, campo, valor, bruto)
    if any(navio.programacao is None or navio.navio is None for navio in navios):
        raise LayoutMudou("linha do lineup sem programação ou navio")
    return navios


def _preencher_navio(navio: NavioLineup, campo: str, valor: str) -> None:
    if campo == "nr_programacao":
        navio.programacao = ou_nulo(valor)
    elif campo == "berco":
        navio.berco = ou_nulo(valor)
    elif campo == "navio":
        navio.navio = ou_nulo(valor)
    elif campo == "sit":
        navio.situacao_programacao = ou_nulo(valor)
    elif campo == "fundeio":
        navio.fundeio = data_br_para_iso(valor)
    elif campo == "atracao":
        navio.atracacao = data_br_para_iso(valor)
    elif campo == "desatracacao":
        navio.desatracacao = data_br_para_iso(valor)
    elif campo == "agencia":
        navio.agencia = ou_nulo(valor)


def _preencher_carga(carga: Json, campo: str, valor: str, bruto: str) -> None:
    if campo == "nome_operador":
        carga["operador"] = ou_nulo(valor)
    elif campo == "ds_mercad":
        carga["mercadoria"] = ou_nulo(valor)
    elif campo == "programado":
        carga["quantidade"] = numero(valor)
    elif campo == "progress_bar":
        carga["progresso_pct"] = _progresso(texto_limpo(bruto))
