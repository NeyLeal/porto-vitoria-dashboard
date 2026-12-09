import contextlib
import json
import time

import pytest

from coletor.parser_json import (
    carregar_json,
    interpretar_agenda,
    interpretar_bercos_agora,
)
from coletor.parser_lineup import interpretar_lineup
from coletor.parser_pcn import interpretar_pcn
from coletor.tipos import LayoutMudou
from tests.conftest import ler_amostra


def pcn(nome: str):
    return interpretar_pcn(ler_amostra(nome).decode("utf-8"))


def lineup():
    return interpretar_lineup(ler_amostra("lineup.html").decode("iso-8859-1"))


def test_atracados_produz_registros_esperados() -> None:
    pagina = pcn("atracado.html")
    assert pagina.atualizada_em == "2026-12-09T10:11:01-03:00"
    assert len(pagina.navios) == 6
    topazio = pagina.navios[1]
    assert topazio.duv == "528472026"
    assert topazio.identificador == "2164-0/2026"
    assert topazio.berco == "103"
    assert topazio.navio == "SAPURA TOPAZIO (REB)"
    assert topazio.bandeira == "Brasil"
    assert topazio.comprimento_m == 146
    assert topazio.calado_chegada == "5/5"
    assert topazio.calado_saida == "5/5"
    assert topazio.cais == "Vitoria"
    assert topazio.terminal == "Vitória"
    assert topazio.data_1 == "2026-12-08T19:35:00-03:00"
    assert topazio.data_2 == "2026-12-11T17:00:00-03:00"
    assert topazio.cargas == [
        {
            "operacao": "desembarque",
            "mercadoria": "Carga Geral Offshore",
            "quantidade": 2000,
            "unidade": "t",
            "embalagem": "Outras",
        }
    ]


def test_atracados_acentos_em_utf8_e_navio_sem_duv() -> None:
    pagina = pcn("atracado.html")
    macae = pagina.navios[0]
    assert macae.navio == "MACAÉ"
    assert macae.duv is None
    assert macae.operador is None
    ethra = pagina.navios[2]
    assert ethra.operador == "MULTILIFT LOGÍSTICA LTDA"
    assert ethra.cargas[0]["mercadoria"] == "Bobinas de aços inoxidáveis"
    assert ethra.cargas[0]["operacao"] == "embarque"


def test_valores_ausentes_ou_traco_viram_nulo() -> None:
    macae = pcn("atracado.html").navios[0]
    assert macae.cargas[0] == {
        "operacao": "desembarque",
        "mercadoria": None,
        "quantidade": None,
        "unidade": None,
        "embalagem": None,
    }
    conteiner = pcn("atracado.html").navios[4]
    assert conteiner.cargas[0]["mercadoria"] is None
    assert conteiner.cargas[0]["quantidade"] is None
    assert conteiner.cargas[0]["embalagem"] == "Conteiner 20"


def test_barra_le_cinco_registros_com_data_de_chegada() -> None:
    pagina = pcn("barra.html")
    assert len(pagina.navios) == 5
    assert [n.data_1 for n in pagina.navios][:3] == [
        "2015-04-15T08:00:00-03:00",
        "2023-12-18T00:00:00-03:00",
        "2026-12-07T17:00:00-03:00",
    ]
    kotka = pagina.navios[2]
    assert kotka.duv == "568582026"
    assert kotka.identificador == "2026056858/2026"
    assert len(kotka.cargas) == 2
    assert kotka.terminal == "TVV"
    assert pagina.navios[1].terminal == "Barra do Riacho/Portocel"
    assert pagina.navios[0].terminal == "São Torquato"


def test_esperados_le_vinte_e_um_registros_com_dois_produtos() -> None:
    pagina = pcn("esperado.html")
    assert len(pagina.navios) == 21
    carol = next(n for n in pagina.navios if n.navio == "MORNING CAROL")
    assert [c["mercadoria"] for c in carol.cargas] == [
        "Automovel",
        "Maquinas e equipamentos industriais",
    ]
    assert [c["unidade"] for c in carol.cargas] == ["un", "t"]
    assert carol.data_1 == "2026-12-10T06:00:00-03:00"


def test_lineup_em_iso_8859_1_preserva_acentos_e_secoes() -> None:
    linhas = lineup()
    assert len(linhas) == 30
    assert [
        sum(1 for linha in linhas if linha.secao == s) for s in ("atracado", "na_barra", "esperado")
    ] == [6, 3, 21]
    macae = linhas[5]
    assert macae.navio == "MACAÉ"
    assert macae.programacao == "798"
    ethra = linhas[0]
    assert ethra.programacao == "2026057753"
    assert ethra.berco == "202"
    assert ethra.fundeio == "2026-12-06T22:00:00-03:00"
    assert ethra.atracacao == "2026-12-07T10:55:00-03:00"
    assert ethra.desatracacao == "2026-12-10T10:47:00-03:00"
    assert ethra.progresso_pct == 59.64
    assert ethra.cargas[0]["mercadoria"] == "Bobinas de aços inoxidáveis"
    assert ethra.cargas[0]["quantidade"] == 9664
    assert linhas[5].progresso_pct is None
    two = next(linha for linha in linhas if linha.programacao == "2026058467")
    assert len(two.cargas) == 2


def test_bercos_agora_le_dezoito_bercos_com_posicao() -> None:
    bercos = interpretar_bercos_agora(ler_amostra("painel.json").decode("utf-8"))
    assert len(bercos) == 18
    por_codigo = {b["codigo"]: b for b in bercos}
    assert por_codigo["102"]["status"] == "atracado"
    assert por_codigo["102"]["navio"] == "MACAÉ"
    assert por_codigo["102"]["inicio"] == "2026-12-09T07:00:00-03:00"
    assert por_codigo["101"]["status"] == "disponivel"
    assert por_codigo["101"]["atracacao"] is None
    assert por_codigo["101"]["terminal"] == "Vitória"
    assert por_codigo["203"]["terminal"] == "TVV"
    assert por_codigo["906"]["terminal"] == "Outros"
    assert por_codigo["101"]["x"] is not None
    assert sum(1 for b in bercos if b["status"] == "disponivel") == 11


def test_agenda_le_vinte_e_um_eventos() -> None:
    eventos = interpretar_agenda(ler_amostra("agenda.json").decode("utf-8"))
    assert len(eventos) == 21
    assert {e["tipo"] for e in eventos} == {"atracacao"}
    primeiro = eventos[0]
    assert primeiro == {
        "berco": "101",
        "inicio": "2026-12-08T09:10:00-03:00",
        "fim": "2026-12-09T07:40:00-03:00",
        "tipo": "atracacao",
        "descricao": "ISLAND ENFORCER (REB)",
    }


def test_html_com_scripts_e_tags_nos_campos_vira_so_texto() -> None:
    html = ler_amostra("atracado.html").decode("utf-8")
    adulterado = html.replace("MARINHA DE GUERRA.", "&lt;script&gt;alert(1)&lt;/script&gt;.")
    adulterado = adulterado.replace(
        "Vitoria.<br /><br />-", "<script>x()</script>Vitoria.<br /><br />-"
    )
    macae = interpretar_pcn(adulterado).navios[0]
    assert macae.agencia == "<script>alert(1)</script>"
    assert "<" not in (macae.cais or "")
    assert "script" not in (macae.cais or "").lower() or macae.cais == "x()Vitoria"


def test_pcn_sem_data_de_atualizacao_ou_sem_colunas_e_layout_mudou() -> None:
    html = ler_amostra("atracado.html").decode("utf-8")
    with pytest.raises(LayoutMudou):
        interpretar_pcn(html.replace("Última atualização", "Atualizado"))
    with pytest.raises(LayoutMudou):
        interpretar_pcn(html.replace("NAVIO", "SHIP"))


def test_pcn_com_linha_truncada_e_layout_mudou() -> None:
    html = ler_amostra("barra.html").decode("utf-8")
    truncado = html[: html.index("<tr valign='top'>") + 40]
    with pytest.raises(LayoutMudou):
        interpretar_pcn(truncado)


def test_pcn_sem_bloco_do_navio_e_layout_mudou() -> None:
    html = ler_amostra("barra.html").decode("utf-8").replace("<b>799/2026", "<i>799/2026")
    with pytest.raises(LayoutMudou):
        interpretar_pcn(html)


def test_pcn_sem_linhas_e_valido_e_vazio() -> None:
    html = ler_amostra("barra.html").decode("utf-8")
    cabecalho = html[: html.index("<tr valign='top'>")] + "</table></html>"
    assert interpretar_pcn(cabecalho).navios == []


def test_lineup_sem_titulo_ou_com_linha_fora_de_secao_e_layout_mudou() -> None:
    html = ler_amostra("lineup.html").decode("iso-8859-1")
    with pytest.raises(LayoutMudou):
        interpretar_lineup("<html>nada</html>")
    sem_secoes = html.replace("1 - Atracados", "x").replace("<td>", "<td class=a>")
    with pytest.raises(LayoutMudou):
        interpretar_lineup(sem_secoes)


def test_lineup_com_campo_antes_da_programacao_e_layout_mudou() -> None:
    html = (
        "<title>LINEUP</title><table><tr><td>1 - Atracados</td></tr></table>"
        '<span id="id_sc_field_berco_1">1</span>'
    )
    with pytest.raises(LayoutMudou):
        interpretar_lineup(html)
    html = '<title>LINEUP</title><span id="id_sc_field_ds_mercad_1">x</span>'
    with pytest.raises(LayoutMudou):
        interpretar_lineup(html)


def test_lineup_sem_navio_e_layout_mudou() -> None:
    html = (
        "<title>LINEUP</title><table><tr><td>1 - Atracados</td></tr></table>"
        '<span id="id_sc_field_nr_programacao_1">2026000001</span>'
    )
    with pytest.raises(LayoutMudou):
        interpretar_lineup(html)


def test_json_invalido_ou_sem_chaves_e_layout_mudou() -> None:
    with pytest.raises(LayoutMudou):
        carregar_json("{nao e json")
    with pytest.raises(LayoutMudou):
        carregar_json("[1, 2]")
    with pytest.raises(LayoutMudou):
        interpretar_bercos_agora(json.dumps({"resumo": {}}))
    with pytest.raises(LayoutMudou):
        interpretar_bercos_agora(json.dumps({"bercos": [{"cd_berco": "1"}], "pontos": []}))
    with pytest.raises(LayoutMudou):
        interpretar_agenda(json.dumps({"bercos": [], "eventos": "x"}))
    with pytest.raises(LayoutMudou):
        interpretar_agenda(json.dumps({"bercos": [], "eventos": [{"cd_berco": "1"}]}))


def test_status_de_berco_e_tipo_de_evento_desconhecidos_sao_layout_mudou() -> None:
    painel = {"bercos": [{"cd_berco": "1", "ds_berco": "1 - X", "status": "VOANDO"}], "pontos": []}
    with pytest.raises(LayoutMudou):
        interpretar_bercos_agora(json.dumps(painel))
    evento = {"cd_berco": "1", "dt_inicio": "2026-12-09 07:00:00", "tipo": "OUTRO"}
    with pytest.raises(LayoutMudou):
        interpretar_agenda(json.dumps({"bercos": [], "eventos": [evento]}))


def test_status_de_manutencao_e_indisponibilidade() -> None:
    itens = [
        {"cd_berco": "1", "ds_berco": "1 - X", "status": "MANUTENCAO", "cd_porto": "1"},
        {"cd_berco": "2", "ds_berco": "2 - Y", "status": "INDISPONIVEL", "cd_porto": "1"},
    ]
    bercos = interpretar_bercos_agora(json.dumps({"bercos": itens, "pontos": [{"x": 1}]}))
    assert [b["status"] for b in bercos] == ["manutencao", "indisponivel"]
    assert bercos[0]["x"] is None
    eventos = [
        {"cd_berco": "1", "dt_inicio": "2026-12-09 07:00:00", "tipo": "MANUTENCAO"},
        {"cd_berco": "1", "dt_inicio": "2026-12-09 08:00:00", "tipo": "INDISPONIBILIDADE"},
    ]
    resultado = interpretar_agenda(json.dumps({"bercos": [], "eventos": eventos}))
    assert [e["tipo"] for e in resultado] == ["manutencao", "indisponivel"]
    assert resultado[0]["fim"] is None


def test_lineup_com_muitos_campos_sem_fechamento_termina_rapido() -> None:
    html = "<title>LINEUP</title>" + '<span id="id_sc_field_navio_1">x' * 20000
    inicio = time.perf_counter()
    with contextlib.suppress(LayoutMudou):
        interpretar_lineup(html)
    assert time.perf_counter() - inicio < 2
