import re
from typing import Any

from coletor.tipos import Json

ISO = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$")
Numero = (int, float)


def _verificar(valor: Any, tipo: Any, caminho: str) -> None:
    if tipo == "iso":
        assert valor is None or (isinstance(valor, str) and ISO.match(valor)), caminho
        return
    if tipo == "iso!":
        assert isinstance(valor, str) and ISO.match(valor), caminho
        return
    if isinstance(tipo, tuple) and None in tipo:
        if valor is None:
            return
        tipo = tuple(t for t in tipo if t is not None)
    assert isinstance(valor, tipo), f"{caminho}: {valor!r}"
    assert not isinstance(valor, bool) or bool in (tipo if isinstance(tipo, tuple) else (tipo,))
    if isinstance(valor, str):
        assert valor not in {"", "-"}, f"{caminho}: texto vazio"


def _campos(objeto: Json, esquema: dict[str, Any], caminho: str) -> None:
    assert set(objeto) == set(esquema), f"{caminho}: {set(objeto) ^ set(esquema)}"
    for nome, tipo in esquema.items():
        _verificar(objeto[nome], tipo, f"{caminho}.{nome}")


CARGA = {
    "operacao": str,
    "mercadoria": (str, None),
    "quantidade": (*Numero, None),
    "unidade": (str, None),
    "embalagem": (str, None),
}
NAVIO = {
    "duv": str,
    "situacao": str,
    "atracacao": (str, None),
    "programacao": (str, None),
    "navio": (str, None),
    "bandeira": (str, None),
    "comprimento_m": (*Numero, None),
    "calado_chegada": (str, None),
    "calado_saida": (str, None),
    "agencia": (str, None),
    "operador": (str, None),
    "cais": (str, None),
    "berco": (str, None),
    "terminal": str,
    "eta": "iso",
    "chegada_barra": "iso",
    "atracou_em": "iso",
    "saida_prevista": "iso",
    "progresso_pct": (*Numero, None),
    "movimentacao": (dict, None),
    "cargas": list,
}
BERCO = {
    "codigo": str,
    "nome": str,
    "porto": (str, None),
    "terminal": str,
    "status": str,
    "navio": (str, None),
    "atracacao": (str, None),
    "carga_sentido": (str, None),
    "inicio": "iso",
    "fim": "iso",
    "motivo": (str, None),
    "observacao": (str, None),
    "x": (*Numero, None),
    "y": (*Numero, None),
}
EVENTO = {
    "berco": str,
    "inicio": "iso!",
    "fim": "iso",
    "tipo": str,
    "descricao": (str, None),
}
VISITA = {
    "duv": str,
    "navio": (str, None),
    "bandeira": (str, None),
    "comprimento_m": (*Numero, None),
    "agencia": (str, None),
    "operador": (str, None),
    "cais": (str, None),
    "terminal": (str, None),
    "berco": (str, None),
    "cargas": list,
    "visto_primeiro_em": "iso!",
    "visto_ultimo_em": "iso!",
    "eta": "iso",
    "chegou_barra": "iso",
    "atracou": "iso",
    "desatracou": "iso",
    "progresso_max_pct": (*Numero, None),
    "situacao_atual": str,
    "espera_barra_h": (*Numero, None),
    "tempo_atracado_h": (*Numero, None),
}
DIA = {
    "dia": str,
    "atracados_max": int,
    "na_barra_max": int,
    "esperados_max": int,
    "atracacoes": int,
    "desatracacoes": int,
    "espera_media_barra_h": (*Numero, None),
    "ocupacao_bercos_pct": (*Numero, None),
    "toneladas_por_mercadoria": dict,
    "toneladas_por_terminal": dict,
    "por_sentido": dict,
}


def validar_agora(agora: Json) -> None:
    opcionais = {"verificado_em": "iso!"} if "verificado_em" in agora else {}
    _campos(
        agora,
        {
            **opcionais,
            "versao": int,
            "coletado_em": "iso!",
            "fonte_atualizada_em": "iso",
            "resumo": dict,
            "navios": list,
            "bercos": list,
            "agenda_bercos": list,
            "fontes": dict,
        },
        "agora",
    )
    assert agora["versao"] == 1
    _campos(
        agora["resumo"],
        {
            "atracados": int,
            "na_barra": int,
            "esperados": int,
            "bercos_disponiveis": int,
            "bercos_manutencao": int,
            "bercos_indisponiveis": int,
        },
        "resumo",
    )
    for navio in agora["navios"]:
        _campos(navio, NAVIO, "navio")
        assert navio["situacao"] in {"atracado", "na_barra", "esperado"}
        for carga in navio["cargas"]:
            _campos(carga, CARGA, "carga")
    for berco in agora["bercos"]:
        _campos(berco, BERCO, "berco")
        assert berco["status"] in {"disponivel", "atracado", "manutencao", "indisponivel"}
    for evento in agora["agenda_bercos"]:
        _campos(evento, EVENTO, "evento")
        assert evento["tipo"] in {"atracacao", "manutencao", "indisponivel"}
    assert set(agora["fontes"].values()) <= {"ok", "falhou", "layout_mudou"}


def validar_visitas(arquivo: Json) -> None:
    _campos(arquivo, {"versao": int, "mes": str, "visitas": list}, "visitas")
    assert arquivo["versao"] == 1
    for visita in arquivo["visitas"]:
        _campos(visita, VISITA, "visita")
        for carga in visita["cargas"]:
            _campos(carga, CARGA, "carga")


def validar_bercos(arquivo: Json) -> None:
    _campos(arquivo, {"versao": int, "mes": str, "horas": list}, "bercos")
    for entrada in arquivo["horas"]:
        assert set(entrada) == {"hora", "bercos"}
        assert ISO.match(entrada["hora"])
        assert entrada["hora"].endswith(":00:00-03:00")
        assert all(isinstance(v, str) for v in entrada["bercos"].values())


def validar_diario(arquivo: Json) -> None:
    _campos(arquivo, {"versao": int, "ano": int, "dias": list}, "diario")
    for dia in arquivo["dias"]:
        _campos(dia, DIA, "dia")


def validar_coleta(coleta: Json) -> None:
    _campos(
        coleta,
        {"versao": int, "ultima_coleta": "iso!", "ultima_com_mudanca": "iso!", "fontes": dict},
        "coleta",
    )
    for entrada in coleta["fontes"].values():
        _campos(
            entrada,
            {"status": str, "ultimo_ok": "iso", "falhas_seguidas": int},
            "fonte",
        )


def validar_indice(indice: Json) -> None:
    _campos(indice, {"versao": int, "visitas": list, "bercos": list, "diario": list}, "indice")
    assert all(isinstance(ano, int) for ano in indice["diario"])
