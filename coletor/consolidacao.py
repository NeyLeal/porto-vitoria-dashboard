import re
from datetime import datetime, timedelta

from coletor.fontes import STATUS_OK, ResultadoFonte
from coletor.normalizacao import chave_nome, normalizar_empresa
from coletor.parser_lineup import NavioLineup
from coletor.parser_pcn import NavioPcn, PaginaPcn
from coletor.tempo import de_iso, para_iso
from coletor.tipos import Json

VERSAO = 1
LIMITE_DIAS_NA_BARRA = 60
SITUACAO_POR_FONTE = {"atracados": "atracado", "barra": "na_barra", "esperados": "esperado"}
ORDEM_SITUACAO = {"atracado": 0, "na_barra": 1, "esperado": 2}
CAMPOS_DO_LINEUP = (
    "berco",
    "chegada_barra",
    "eta",
    "saida_prevista",
    "atracou_em",
    "progresso_pct",
    "movimentacao",
)
_PROGRAMACAO = re.compile(r"^\d{10}$")
_DUV = re.compile(r"^(\d+)(\d{4})$")


def programacao_da_duv(duv: str | None) -> str | None:
    if duv is None:
        return None
    encontrado = _DUV.match(duv)
    if encontrado is None:
        return None
    return f"{encontrado.group(2)}{int(encontrado.group(1)):06d}"


def _programacao(pcn: NavioPcn, situacao: str) -> str | None:
    if situacao == "atracado":
        return programacao_da_duv(pcn.duv)
    numero_programacao = (pcn.identificador or "").split("/")[0]
    return numero_programacao if _PROGRAMACAO.match(numero_programacao) else None


def navio_de_pcn(pcn: NavioPcn, situacao: str) -> Json:
    programacao = _programacao(pcn, situacao)
    identificador = pcn.identificador
    atracado = situacao == "atracado"
    return {
        "duv": pcn.duv or programacao or identificador,
        "situacao": situacao,
        "atracacao": identificador if atracado else None,
        "programacao": programacao,
        "navio": pcn.navio,
        "bandeira": pcn.bandeira,
        "comprimento_m": pcn.comprimento_m,
        "calado_chegada": pcn.calado_chegada,
        "calado_saida": pcn.calado_saida,
        "agencia": pcn.agencia,
        "operador": pcn.operador,
        "cais": pcn.cais,
        "berco": pcn.berco if atracado else None,
        "terminal": pcn.terminal,
        "eta": pcn.data_1 if situacao == "esperado" else None,
        "chegada_barra": pcn.data_1 if situacao == "na_barra" else None,
        "atracou_em": pcn.data_1 if atracado else None,
        "saida_prevista": pcn.data_2 if atracado else None,
        "progresso_pct": None,
        "movimentacao": None,
        "cargas": pcn.cargas,
    }


def _recente_na_barra(pcn: NavioPcn, agora: datetime) -> bool:
    if pcn.data_1 is None:
        return True
    return de_iso(pcn.data_1) >= agora - timedelta(days=LIMITE_DIAS_NA_BARRA)


def _navios_da_fonte(
    fonte: str,
    resultado: ResultadoFonte,
    anterior: Json | None,
    agora: datetime,
) -> list[Json]:
    situacao = SITUACAO_POR_FONTE[fonte]
    if resultado.status != STATUS_OK:
        antigos = (anterior or {}).get("navios", [])
        return [dict(navio) for navio in antigos if navio.get("situacao") == situacao]
    pagina: PaginaPcn = resultado.dados
    return [
        navio_de_pcn(pcn, situacao)
        for pcn in pagina.navios
        if situacao != "na_barra" or _recente_na_barra(pcn, agora)
    ]


def _indexar_lineup(
    linhas: list[NavioLineup],
) -> tuple[dict[str, NavioLineup], dict[tuple[str, str], NavioLineup]]:
    por_programacao: dict[str, NavioLineup] = {}
    por_nome: dict[tuple[str, str], NavioLineup] = {}
    for linha in linhas:
        if linha.programacao:
            por_programacao.setdefault(linha.programacao, linha)
        por_nome.setdefault((linha.secao, chave_nome(linha.navio)), linha)
    return por_programacao, por_nome


def _movimentacao_da_carga(carga: Json) -> Json:
    quantidade = carga.get("quantidade")
    percentual = carga.get("progresso_pct")
    total = quantidade if isinstance(quantidade, int | float) and quantidade > 0 else None
    limitado = min(percentual, 100) if percentual is not None else None
    movimentado = restante = None
    if total is not None and limitado is not None:
        movimentado = round(total * limitado / 100)
        restante = max(total - movimentado, 0)
    return {
        "mercadoria": carga.get("mercadoria"),
        "operador": normalizar_empresa(carga.get("operador")),
        "total": total,
        "movimentado": movimentado,
        "restante": restante,
        "progresso_pct": limitado,
    }


def _unidade_das_cargas(cargas: list[Json]) -> str | None:
    unidades = {c.get("unidade") for c in cargas if c.get("quantidade") is not None}
    if len(unidades) == 1:
        unica = next(iter(unidades))
        return unica if isinstance(unica, str) else None
    return None


def montar_movimentacao(linha: NavioLineup, cargas_pcn: list[Json]) -> Json | None:
    cargas = [_movimentacao_da_carga(carga) for carga in linha.cargas]
    validas = [c for c in cargas if c["movimentado"] is not None]
    if not validas:
        return None
    total = sum(c["total"] for c in validas)
    movimentado = sum(c["movimentado"] for c in validas)
    return {
        "unidade": _unidade_das_cargas(cargas_pcn),
        "total": total,
        "movimentado": movimentado,
        "restante": sum(c["restante"] for c in validas),
        "progresso_pct": round(movimentado / total * 100, 2),
        "cargas": cargas,
    }


def _enriquecer_com_lineup(navios: list[Json], linhas: list[NavioLineup]) -> None:
    por_programacao, por_nome = _indexar_lineup(linhas)
    for navio in navios:
        linha = por_programacao.get(navio["programacao"] or "") or por_nome.get(
            (navio["situacao"], chave_nome(navio["navio"]))
        )
        if linha is None:
            continue
        navio["berco"] = navio["berco"] or linha.berco
        navio["saida_prevista"] = navio["saida_prevista"] or linha.desatracacao
        if navio["situacao"] == "atracado":
            navio["atracou_em"] = navio["atracou_em"] or linha.atracacao
            navio["chegada_barra"] = navio["chegada_barra"] or linha.fundeio
        elif navio["situacao"] == "na_barra":
            navio["chegada_barra"] = navio["chegada_barra"] or linha.fundeio
        else:
            navio["eta"] = navio["eta"] or linha.fundeio
        navio["progresso_pct"] = linha.progresso_pct
        navio["movimentacao"] = montar_movimentacao(linha, navio["cargas"])


def _completar_com_anterior(navios: list[Json], anterior: Json | None) -> None:
    antigos = {navio["duv"]: navio for navio in (anterior or {}).get("navios", [])}
    for navio in navios:
        antigo = antigos.get(navio["duv"])
        if antigo is None:
            continue
        for campo in CAMPOS_DO_LINEUP:
            if navio.get(campo) is None:
                navio[campo] = antigo.get(campo)


def _chave_ordem(navio: Json) -> tuple[int, str, str]:
    momento = navio["atracou_em"] or navio["chegada_barra"] or navio["eta"] or ""
    return ORDEM_SITUACAO[navio["situacao"]], momento, str(navio["duv"])


def montar_navios(
    resultados: dict[str, ResultadoFonte], anterior: Json | None, agora: datetime
) -> list[Json]:
    navios: list[Json] = []
    for fonte in SITUACAO_POR_FONTE:
        navios.extend(_navios_da_fonte(fonte, resultados[fonte], anterior, agora))
    lineup = resultados["lineup"]
    if lineup.status == STATUS_OK:
        _enriquecer_com_lineup(navios, lineup.dados)
    else:
        _completar_com_anterior(navios, anterior)
    for navio in navios:
        navio["agencia"] = normalizar_empresa(navio.get("agencia"))
        navio["operador"] = normalizar_empresa(navio.get("operador"))
    unicos: dict[str, Json] = {}
    for navio in sorted(navios, key=_chave_ordem):
        unicos.setdefault(str(navio["duv"]), navio)
    return list(unicos.values())


def _lista_ou_anterior(resultado: ResultadoFonte, anterior: Json | None, chave: str) -> list[Json]:
    if resultado.status == STATUS_OK:
        return list(resultado.dados)
    return [dict(item) for item in (anterior or {}).get(chave, [])]


def _fonte_atualizada_em(
    resultados: dict[str, ResultadoFonte], anterior: Json | None
) -> str | None:
    datas: list[str] = [
        resultados[fonte].dados.atualizada_em
        for fonte in SITUACAO_POR_FONTE
        if resultados[fonte].status == STATUS_OK and resultados[fonte].dados.atualizada_em
    ]
    if datas:
        return max(datas)
    anterior_data: str | None = (anterior or {}).get("fonte_atualizada_em")
    return anterior_data


def montar_agora(
    resultados: dict[str, ResultadoFonte], anterior: Json | None, agora: datetime
) -> Json:
    navios = montar_navios(resultados, anterior, agora)
    bercos = _lista_ou_anterior(resultados["bercos_agora"], anterior, "bercos")
    agenda = _lista_ou_anterior(resultados["bercos_agenda"], anterior, "agenda_bercos")
    contagem = {
        status: sum(1 for berco in bercos if berco["status"] == status)
        for status in ("disponivel", "manutencao", "indisponivel")
    }
    lido = any(resultado.status == STATUS_OK for resultado in resultados.values())
    verificado_em = para_iso(agora) if lido else (anterior or {}).get("verificado_em")
    agora_json: Json = {
        "versao": VERSAO,
        "coletado_em": para_iso(agora),
        "fonte_atualizada_em": _fonte_atualizada_em(resultados, anterior),
        "resumo": {
            "atracados": sum(1 for n in navios if n["situacao"] == "atracado"),
            "na_barra": sum(1 for n in navios if n["situacao"] == "na_barra"),
            "esperados": sum(1 for n in navios if n["situacao"] == "esperado"),
            "bercos_disponiveis": contagem["disponivel"],
            "bercos_manutencao": contagem["manutencao"],
            "bercos_indisponiveis": contagem["indisponivel"],
        },
        "navios": navios,
        "bercos": bercos,
        "agenda_bercos": agenda,
        "fontes": {fonte: resultado.status for fonte, resultado in resultados.items()},
    }
    if verificado_em is not None:
        agora_json["verificado_em"] = verificado_em
    return agora_json
