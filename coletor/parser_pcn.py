import re
from dataclasses import dataclass, field

from coletor.normalizacao import (
    numero,
    ou_nulo,
    quantidade_e_unidade,
    sem_ponto_final,
    terminal_por_cais,
    texto_limpo,
)
from coletor.tempo import data_br_para_iso, datas_br_para_iso
from coletor.tipos import Json, LayoutMudou

_INICIO_LINHA = re.compile(r"<tr\b[^>]*valign=['\"]?top['\"]?[^>]*>", re.IGNORECASE)
_CELULA = re.compile(r"<td\b[^>]*>", re.IGNORECASE)
_BR = re.compile(r"<br\s*/?>", re.IGNORECASE)
_DUV = re.compile(r"DUV:\s*(\d+)")
_BLOCO_NAVIO = re.compile(
    r"<b>(?!\s*DUV)([^<]*)<br\s*/?>([^<]*)<br\s*/?>([^<]*)</b>", re.IGNORECASE
)
_BANDEIRA = re.compile(r"Bandeira:\s*([^<]*)")
_COMPRIMENTO = re.compile(r"Compr\.:\s*(\d+)")
_CALADO_CHEGADA = re.compile(r"Cal\.\s*Cheg\.:\s*([^\s<]+)")
_CALADO_SAIDA = re.compile(r"Cal\.\s*Sa[^:]{1,3}da:\s*([^\s<]+)")
_ATUALIZACAO = re.compile(r"[ÚU]ltima atualiza\S+\s+(\d{2}/\d{2}/\d{4}\s+\d{2}:\d{2}(?::\d{2})?)")
_COLUNAS_ESPERADAS = ("NAVIO", "OPERA")


@dataclass
class NavioPcn:
    duv: str | None
    identificador: str | None
    berco: str | None
    navio: str | None
    bandeira: str | None
    comprimento_m: int | float | None
    calado_chegada: str | None
    calado_saida: str | None
    agencia: str | None
    cais: str | None
    operador: str | None
    data_1: str | None
    data_2: str | None
    cargas: list[Json] = field(default_factory=list)

    @property
    def terminal(self) -> str:
        return terminal_por_cais(self.cais)


@dataclass
class PaginaPcn:
    atualizada_em: str | None
    navios: list[NavioPcn]


def _linhas_celula(celula: str) -> list[str]:
    return [texto_limpo(parte) for parte in _BR.split(celula)]


def _cargas(celula: str) -> list[Json]:
    partes = [texto_limpo(parte) for parte in _BR.split(celula)]
    cargas: list[Json] = []
    for inicio in range(0, len(partes), 5):
        bloco = [*partes[inicio : inicio + 5], "", "", ""]
        operacao = ou_nulo(bloco[0])
        if operacao is None:
            continue
        mercadoria, separador, quantidade_bruta = bloco[1].rpartition("/")
        if not separador:
            mercadoria, quantidade_bruta = bloco[1], ""
        quantidade, unidade = quantidade_e_unidade(quantidade_bruta)
        cargas.append(
            {
                "operacao": operacao.lower(),
                "mercadoria": sem_ponto_final(mercadoria),
                "quantidade": quantidade,
                "unidade": unidade,
                "embalagem": sem_ponto_final(bloco[2]),
            }
        )
    return cargas


def _celulas(segmento: str) -> list[str]:
    return _CELULA.split(segmento)[1:]


def _navio(segmento: str) -> NavioPcn:
    celulas = _celulas(segmento)
    if len(celulas) < 4:
        raise LayoutMudou("linha com menos de 4 colunas")
    primeira = celulas[0]
    bloco = _BLOCO_NAVIO.search(primeira)
    if bloco is None:
        raise LayoutMudou("bloco do navio ausente")
    duv = _DUV.search(primeira)
    bandeira = _BANDEIRA.search(primeira)
    comprimento = _COMPRIMENTO.search(primeira)
    calado_chegada = _CALADO_CHEGADA.search(primeira)
    calado_saida = _CALADO_SAIDA.search(primeira)
    agencia_cais_operador = [*_linhas_celula(celulas[1]), "", "", "", "", ""]
    agencia, cais, operador = (
        agencia_cais_operador[0],
        agencia_cais_operador[2],
        agencia_cais_operador[4],
    )
    datas_iso: list[str | None] = [
        *datas_br_para_iso(texto_limpo(_BR.sub(" | ", celulas[2]))),
        None,
        None,
    ]
    return NavioPcn(
        duv=duv.group(1) if duv else None,
        identificador=sem_ponto_final(texto_limpo(bloco.group(1))),
        berco=sem_ponto_final(texto_limpo(bloco.group(2))),
        navio=sem_ponto_final(texto_limpo(bloco.group(3))),
        bandeira=ou_nulo(texto_limpo(bandeira.group(1))) if bandeira else None,
        comprimento_m=numero(comprimento.group(1)) if comprimento else None,
        calado_chegada=ou_nulo(calado_chegada.group(1)) if calado_chegada else None,
        calado_saida=ou_nulo(calado_saida.group(1)) if calado_saida else None,
        agencia=sem_ponto_final(agencia),
        cais=sem_ponto_final(cais),
        operador=sem_ponto_final(operador),
        data_1=datas_iso[0],
        data_2=datas_iso[1],
        cargas=_cargas(celulas[3]),
    )


def interpretar_pcn(conteudo: str) -> PaginaPcn:
    partes = _INICIO_LINHA.split(conteudo)
    cabecalho = texto_limpo(partes[0]).upper()
    atualizacao = _ATUALIZACAO.search(texto_limpo(partes[0]))
    if atualizacao is None:
        raise LayoutMudou("data de atualização ausente")
    if not all(coluna in cabecalho for coluna in _COLUNAS_ESPERADAS):
        raise LayoutMudou("cabeçalho sem as colunas esperadas")
    segmentos = partes[1:]
    if segmentos:
        segmentos[-1] = segmentos[-1].split("</table>", 1)[0]
    return PaginaPcn(
        atualizada_em=data_br_para_iso(atualizacao.group(1)),
        navios=[_navio(segmento) for segmento in segmentos],
    )
