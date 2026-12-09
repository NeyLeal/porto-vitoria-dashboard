import json
from statistics import fmean
from typing import Any

from coletor.normalizacao import ou_nulo, terminal_por_cais
from coletor.tempo import data_servidor_para_iso
from coletor.tipos import Json, LayoutMudou


def carregar_json(conteudo: str) -> Json:
    try:
        dados = json.loads(conteudo)
    except json.JSONDecodeError as erro:
        raise LayoutMudou("JSON inválido") from erro
    if not isinstance(dados, dict):
        raise LayoutMudou("raiz do JSON não é um objeto")
    return dados


def _lista(dados: Json, chave: str) -> list[Json]:
    valor = dados.get(chave)
    if not isinstance(valor, list) or not all(isinstance(item, dict) for item in valor):
        raise LayoutMudou(f"chave {chave} ausente ou inválida")
    return valor


def _texto(valor: Any) -> str | None:
    if valor is None:
        return None
    return ou_nulo(str(valor))


def _status_berco(item: Json) -> str:
    status = (_texto(item.get("status")) or "").upper()
    if status.startswith("DISPON"):
        return "disponivel"
    if status.startswith("ATRAC"):
        return "atracado"
    if status.startswith("MANUT"):
        return "manutencao"
    if status.startswith("INDISP"):
        return "indisponivel"
    raise LayoutMudou("status de berço desconhecido")


def _posicoes(pontos: list[Json]) -> dict[tuple[str, str], tuple[float, float]]:
    agrupados: dict[tuple[str, str], list[tuple[float, float]]] = {}
    for ponto in pontos:
        try:
            latitude = float(ponto["latitude"])
            longitude = float(ponto["longitude"])
        except (KeyError, TypeError, ValueError):
            continue
        chave = (str(ponto.get("cd_porto")), str(ponto.get("cd_berco")))
        agrupados.setdefault(chave, []).append((latitude, longitude))
    return {
        chave: (
            round(fmean(par[1] for par in valores), 6),
            round(fmean(par[0] for par in valores), 6),
        )
        for chave, valores in agrupados.items()
    }


def interpretar_bercos_agora(conteudo: str) -> list[Json]:
    dados = carregar_json(conteudo)
    itens = _lista(dados, "bercos")
    posicoes = _posicoes(_lista(dados, "pontos")) if "pontos" in dados else {}
    bercos: list[Json] = []
    for item in itens:
        codigo = _texto(item.get("cd_berco"))
        nome = _texto(item.get("ds_berco"))
        if codigo is None or nome is None:
            raise LayoutMudou("berço sem código ou nome")
        status = _status_berco(item)
        posicao = posicoes.get((str(item.get("cd_porto")), codigo))
        bercos.append(
            {
                "codigo": codigo,
                "nome": nome,
                "porto": _texto(item.get("cd_porto")),
                "terminal": terminal_por_cais(nome),
                "status": status,
                "navio": _texto(item.get("nm_navio")),
                "atracacao": _texto(item.get("atracacao")),
                "carga_sentido": _texto(item.get("carga_sentido")),
                "inicio": data_servidor_para_iso(
                    _texto(item.get("dt_inicio_atracacao"))
                    if status == "atracado"
                    else _texto(item.get("dt_inicio_indisponibilidade"))
                ),
                "fim": data_servidor_para_iso(_texto(item.get("dt_fim_indisponibilidade"))),
                "motivo": _texto(item.get("ds_motivo_ativo")),
                "observacao": _texto(item.get("ds_observacao_ativa")),
                "x": posicao[0] if posicao else None,
                "y": posicao[1] if posicao else None,
            }
        )
    return sorted(bercos, key=lambda berco: berco["codigo"])


def _tipo_evento(item: Json) -> str:
    tipo = (_texto(item.get("tipo")) or "").upper()
    if tipo.startswith("ATRAC"):
        return "atracacao"
    if tipo.startswith("MANUT"):
        return "manutencao"
    if tipo.startswith("INDISP"):
        return "indisponivel"
    raise LayoutMudou("tipo de evento desconhecido")


def interpretar_agenda(conteudo: str) -> list[Json]:
    dados = carregar_json(conteudo)
    _lista(dados, "bercos")
    eventos: list[Json] = []
    for item in _lista(dados, "eventos"):
        codigo = _texto(item.get("cd_berco"))
        inicio = data_servidor_para_iso(_texto(item.get("dt_inicio")))
        if codigo is None or inicio is None:
            raise LayoutMudou("evento sem berço ou início")
        fim = data_servidor_para_iso(
            _texto(item.get("dt_fim_exibicao")) or _texto(item.get("dt_fim"))
        )
        eventos.append(
            {
                "berco": codigo,
                "inicio": inicio,
                "fim": fim,
                "tipo": _tipo_evento(item),
                "descricao": _texto(item.get("descricao")),
            }
        )
    return sorted(eventos, key=lambda e: (e["berco"], e["inicio"], e["descricao"] or ""))
