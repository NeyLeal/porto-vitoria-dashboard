import copy
import json
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path

import httpx
import pytest

from coletor import fila
from coletor.fontes import FONTES, ResultadoFonte, coletar_fonte
from coletor.normalizacao import numero
from coletor.tipos import Json
from tests.conftest import AGORA, Servidor, sem_pausa

TOKEN = "t" * 40
SEGREDO_NO_ERRO = "segredo-que-nunca-aparece-" + "x" * 20
URL = "https://painel.exemplo.workers.dev"


def _resultados(servidor: Servidor) -> dict[str, ResultadoFonte]:
    cliente = httpx.Client(transport=httpx.MockTransport(servidor))
    return {
        fonte.id: coletar_fonte(cliente, fonte, AGORA, sem_pausa)
        for fonte in FONTES
        if fonte.id in fila.FONTES_DA_FILA
    }


def _remessa(servidor: Servidor, anterior: Json | None = None) -> Json:
    return fila.montar_remessa(_resultados(servidor), anterior, AGORA)


def _com_falha(servidor: Servidor, fonte: str) -> None:
    servidor.respostas[fonte] = httpx.Response(503)


def _remessa_boa() -> Json:
    return _remessa(Servidor())


def test_remessa_das_amostras_segue_o_formato_do_contrato() -> None:
    remessa = _remessa_boa()
    assert fila.remessa_valida(remessa)
    assert remessa["versao"] == 1
    assert remessa["gerado_em"] == "2026-12-09T10:30:00-03:00"
    assert remessa["fontes"] == {"barra": "ok", "esperados": "ok", "lineup": "ok"}
    assert {navio["situacao"] for navio in remessa["navios"]} == {"na_barra", "esperado"}
    assert all(set(navio) == fila.CHAVES_NAVIO for navio in remessa["navios"])
    assert all(set(c) == fila.CHAVES_CARGA for n in remessa["navios"] for c in n["cargas"])
    assert 0 < len(remessa["navios"]) <= fila.MAXIMO_NAVIOS


def test_navios_na_barra_vem_antes_dos_esperados() -> None:
    situacoes = [navio["situacao"] for navio in _remessa_boa()["navios"]]
    assert situacoes == sorted(situacoes, key=fila.SITUACOES.index)


def test_remessa_nunca_inclui_atracados() -> None:
    assert all(n["situacao"] != "atracado" for n in _remessa_boa()["navios"])


def test_coleta_so_pede_as_tres_fontes_da_fila() -> None:
    servidor = Servidor()
    _resultados(servidor)
    assert len(servidor.pedidos_da_fonte("atracados")) == 0
    assert len(servidor.pedidos_da_fonte("bercos_agora")) == 0
    assert len(servidor.pedidos_da_fonte("bercos_agenda")) == 0
    assert all(len(servidor.pedidos_da_fonte(f)) == 1 for f in fila.FONTES_DA_FILA)


def test_fonte_com_falha_sem_cache_marca_falhou_e_mantem_as_outras() -> None:
    servidor = Servidor()
    _com_falha(servidor, "barra")
    remessa = _remessa(servidor)
    assert remessa["fontes"]["barra"] == "falhou"
    assert remessa["fontes"]["esperados"] == "ok"
    assert remessa["navios"]
    assert {n["situacao"] for n in remessa["navios"]} == {"esperado"}


def test_barra_com_falha_mantem_os_navios_na_barra_da_ultima_remessa_boa() -> None:
    anterior = _remessa_boa()
    na_barra = [n for n in anterior["navios"] if n["situacao"] == "na_barra"]
    assert na_barra
    servidor = Servidor()
    _com_falha(servidor, "barra")
    remessa = _remessa(servidor, anterior)
    assert remessa["fontes"]["barra"] == "falhou"
    assert [n for n in remessa["navios"] if n["situacao"] == "na_barra"] == na_barra
    assert fila.remessa_valida(remessa)


def test_esperados_com_falha_mantem_os_esperados_da_ultima_remessa_boa() -> None:
    anterior = _remessa_boa()
    esperados = [n for n in anterior["navios"] if n["situacao"] == "esperado"]
    assert esperados
    servidor = Servidor()
    _com_falha(servidor, "esperados")
    remessa = _remessa(servidor, anterior)
    assert remessa["fontes"]["esperados"] == "falhou"
    assert [n for n in remessa["navios"] if n["situacao"] == "esperado"] == esperados


def test_lineup_com_falha_completa_campos_do_lineup_pelo_cache() -> None:
    anterior = _remessa_boa()
    servidor = Servidor()
    _com_falha(servidor, "lineup")
    sem_lineup = _remessa(servidor)
    completo = _remessa(servidor, anterior)
    assert completo["fontes"]["lineup"] == "falhou"
    por_duv = {n["duv"]: n for n in anterior["navios"] if n["duv"]}
    ganhou = [
        n
        for n, antes in zip(completo["navios"], sem_lineup["navios"], strict=True)
        if n["duv"] in por_duv and any(n[c] != antes[c] for c in fila.CAMPOS_DO_LINEUP)
    ]
    assert ganhou
    for navio in ganhou:
        for campo in fila.CAMPOS_DO_LINEUP:
            assert navio[campo] == por_duv[navio["duv"]][campo]


def test_todas_as_fontes_falhando_sem_cache_gera_remessa_vazia_valida() -> None:
    servidor = Servidor()
    for fonte in fila.FONTES_DA_FILA:
        _com_falha(servidor, fonte)
    remessa = _remessa(servidor)
    assert remessa["navios"] == []
    assert set(remessa["fontes"].values()) == {"falhou"}
    assert fila.remessa_valida(remessa)


def test_duv_repetido_aparece_uma_vez() -> None:
    anterior = _remessa_boa()
    servidor = Servidor()
    _com_falha(servidor, "barra")
    remessa = _remessa(servidor, anterior)
    duvs = [n["duv"] for n in remessa["navios"] if n["duv"]]
    assert len(duvs) == len(set(duvs))


def test_limita_a_500_navios() -> None:
    remessa = _remessa_boa()
    modelo = remessa["navios"][0]
    remessa["navios"] = [{**modelo, "duv": str(i)} for i in range(fila.MAXIMO_NAVIOS)]
    assert fila.remessa_valida(remessa)
    remessa["navios"].append({**modelo, "duv": "extra"})
    assert not fila.remessa_valida(remessa)


def test_textos_sao_limpos_de_controle_e_formatacao_e_limitados() -> None:
    navio: Json = {
        "situacao": "esperado",
        "navio": "MV\x00 \u202eTESTE\n\tUM\u200b",
        "agencia": "a" * 500,
        "operador": "   ",
        "terminal": None,
        "berco": 7,
        "bandeira": "BR",
        "calado_chegada": None,
        "duv": "1",
        "programacao": None,
        "eta": "2026-12-10 10:00",
        "chegada_barra": "2026-12-10T10:00:00-03:00",
        "comprimento_m": float("inf"),
        "cargas": [{"operacao": "outra", "quantidade": float("nan"), "mercadoria": "x" * 300}],
    }
    resultado = fila._navio_da_fila(navio)
    assert resultado["navio"] == "MV TESTE UM"
    assert len(resultado["agencia"]) == fila.MAXIMO_TEXTO
    assert resultado["operador"] is None
    assert resultado["berco"] is None
    assert resultado["eta"] is None
    assert resultado["chegada_barra"] == "2026-12-10T10:00:00-03:00"
    assert resultado["comprimento_m"] is None
    assert resultado["cargas"][0]["operacao"] is None
    assert resultado["cargas"][0]["quantidade"] is None
    assert len(resultado["cargas"][0]["mercadoria"]) == fila.MAXIMO_TEXTO


def test_limita_as_cargas_de_cada_navio_a_20() -> None:
    carga = {"operacao": "embarque", "mercadoria": "soja", "quantidade": 1}
    navio: Json = {"situacao": "esperado", "cargas": [carga] * 30}
    assert len(fila._navio_da_fila(navio)["cargas"]) == fila.MAXIMO_CARGAS


def test_numero_ignora_infinito_e_nan() -> None:
    assert numero("1e400") is None
    assert numero("9" * 400) is None
    assert numero("inf") is None
    assert numero("nan") is None
    assert numero("12,5") == 12.5


def test_serializar_respeita_o_limite_de_um_mega() -> None:
    remessa = _remessa_boa()
    modelo = remessa["navios"][0]
    grande = {**modelo, "cargas": [{**fila._carga_da_fila({}), "mercadoria": "m" * 200}] * 20}
    remessa["navios"] = [{**grande, "duv": str(i)} for i in range(fila.MAXIMO_NAVIOS)]
    corpo = fila.serializar(remessa)
    assert len(corpo) <= fila.LIMITE_BYTES
    assert fila.remessa_valida(json.loads(corpo))


def test_log_conta_apenas_navios_presentes_no_corpo_enviado(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    recebidos: list[bytes] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        recebidos.append(pedido.content)
        return httpx.Response(204)

    original = fila.montar_remessa

    def remessa_grande(
        resultados: Mapping[str, ResultadoFonte], anterior: Json | None, agora: datetime
    ) -> Json:
        remessa = original(resultados, anterior, agora)
        modelo = remessa["navios"][0]
        carga = {**fila._carga_da_fila({}), "mercadoria": "m" * 200}
        remessa["navios"] = [{**modelo, "duv": str(i), "cargas": [carga] * 20} for i in range(500)]
        return remessa

    with pytest.MonkeyPatch.context() as alteracoes:
        alteracoes.setattr(fila, "montar_remessa", remessa_grande)
        assert _executar(Servidor(), responder, tmp_path) == fila.CODIGO_OK
    total = len(json.loads(recebidos[0])["navios"])
    assert total < 500
    assert f"fila enviada: {total} navios" in capsys.readouterr().out


@pytest.mark.parametrize(
    "alterar",
    [
        lambda r: r.update(versao=2),
        lambda r: r.update(extra=1),
        lambda r: r.pop("fontes"),
        lambda r: r.update(gerado_em="2026-12-09 10:30"),
        lambda r: r.update(gerado_em="2026-13-09T10:30:00-03:00"),
        lambda r: r["fontes"].update(barra="quebrou"),
        lambda r: r["fontes"].update(bercos_agora="ok"),
        lambda r: r["navios"][0].update(situacao="atracado"),
        lambda r: r["navios"][0].update(extra="x"),
        lambda r: r["navios"][0].pop("duv"),
        lambda r: r["navios"][0].update(navio="a\nb"),
        lambda r: r["navios"][0].update(navio="a" * 201),
        lambda r: r["navios"][0].update(comprimento_m=float("inf")),
        lambda r: r["navios"][0].update(comprimento_m=-1),
        lambda r: r["navios"][0].update(comprimento_m=True),
        lambda r: r["navios"][0].update(eta="amanhã"),
        lambda r: r["navios"][0].update(cargas="x"),
        lambda r: r["navios"][0].update(cargas=[{}] * 21),
        lambda r: r["navios"][0].update(cargas=[{"operacao": "x"}]),
        lambda r: r.update(navios={}),
    ],
)
def test_validador_recusa_formato_fora_do_contrato(alterar: object) -> None:
    remessa = copy.deepcopy(_remessa_boa())
    alterar(remessa)  # type: ignore[operator]
    assert not fila.remessa_valida(remessa)


def test_validador_recusa_o_que_nao_e_objeto() -> None:
    assert not fila.remessa_valida([])
    assert not fila.remessa_valida(None)


def test_cache_adulterado_e_descartado(tmp_path: Path) -> None:
    pasta = tmp_path / "cache"
    remessa = _remessa_boa()
    remessa["navios"][0]["comprimento_m"] = float("inf")
    pasta.mkdir()
    (pasta / fila.NOME_DO_CACHE).write_text(json.dumps(remessa), encoding="utf-8")
    assert fila.ler_cache(pasta) is None


@pytest.mark.parametrize("alteracao", ["inteiro", "versao", "tamanho", "aninhamento"])
def test_cache_invalido_e_descartado_sem_interromper_o_envio(
    tmp_path: Path, alteracao: str
) -> None:
    remessa = _remessa_boa()
    if alteracao == "inteiro":
        remessa["navios"][0]["comprimento_m"] = 10**400
    elif alteracao == "versao":
        remessa["versao"] = True
    dados = json.dumps(remessa).encode("utf-8")
    if alteracao == "tamanho":
        dados += b" " * fila.LIMITE_BYTES
    elif alteracao == "aninhamento":
        dados = b"[" * 5000 + b"0" + b"]" * 5000
    (tmp_path / fila.NOME_DO_CACHE).write_bytes(dados)
    recebidos: list[bytes] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        recebidos.append(pedido.content)
        return httpx.Response(204)

    assert _executar(Servidor(), responder, tmp_path) == fila.CODIGO_OK
    assert len(recebidos) == 1
    assert fila.remessa_valida(json.loads(recebidos[0]))


def test_cache_ausente_ou_ilegivel_e_descartado(tmp_path: Path) -> None:
    assert fila.ler_cache(tmp_path / "nao-existe") is None
    (tmp_path / fila.NOME_DO_CACHE).write_text("{", encoding="utf-8")
    assert fila.ler_cache(tmp_path) is None


def test_cache_valido_volta_igual(tmp_path: Path) -> None:
    remessa = _remessa_boa()
    fila.gravar_cache(tmp_path / "novo", fila.serializar(remessa))
    assert fila.ler_cache(tmp_path / "novo") == remessa


@pytest.mark.parametrize(
    "base",
    [
        None,
        "",
        "http://painel.exemplo.workers.dev",
        "https://usuario:senha@painel.exemplo.workers.dev",
        "https://usuario@painel.exemplo.workers.dev",
        "https://painel.exemplo.workers.dev/?a=1",
        "https://painel.exemplo.workers.dev/#x",
        "https://painel.exemplo.workers.dev/outro",
        "https://painel.exemplo.workers.dev:abc",
        "https://",
        "ftp://painel.exemplo.workers.dev",
        "painel.exemplo.workers.dev",
    ],
)
def test_worker_url_invalida_e_recusada(base: str | None) -> None:
    with pytest.raises(fila.ConfiguracaoInvalida):
        fila.endereco_do_envio(base)


@pytest.mark.parametrize("base", [URL, URL + "/", "https://painel.exemplo.workers.dev:8443"])
def test_worker_url_valida_usa_o_caminho_fixo(base: str) -> None:
    endereco = fila.endereco_do_envio(base)
    assert endereco.startswith("https://painel.exemplo.workers.dev")
    assert endereco.endswith("/api/interno/fila")
    assert endereco.count("/api/") == 1


@pytest.mark.parametrize("valor", [None, "", "com espaço", "linha\nnova", "á" * 4, "x" * 513])
def test_token_ausente_ou_malformado_e_recusado(valor: str | None) -> None:
    with pytest.raises(fila.ConfiguracaoInvalida) as erro:
        fila.token_do_ambiente(valor)
    assert (valor or "-") not in str(erro.value) or valor in (None, "", "-")


def test_token_valido_e_aceito() -> None:
    assert fila.token_do_ambiente(TOKEN) == TOKEN


def _cliente_de_envio(
    manipulador: object,
) -> httpx.Client:
    return httpx.Client(
        transport=httpx.MockTransport(manipulador),  # type: ignore[arg-type]
        follow_redirects=False,
    )


def test_envio_usa_bearer_json_e_corpo_exato() -> None:
    pedidos: list[httpx.Request] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        pedidos.append(pedido)
        return httpx.Response(204)

    corpo = fila.serializar(_remessa_boa())
    endereco = fila.endereco_do_envio(URL)
    assert fila.enviar(_cliente_de_envio(responder), endereco, TOKEN, corpo, sem_pausa) is None
    assert len(pedidos) == 1
    assert pedidos[0].method == "POST"
    assert str(pedidos[0].url) == endereco
    assert pedidos[0].headers["authorization"] == f"Bearer {TOKEN}"
    assert pedidos[0].headers["content-type"] == "application/json"
    assert pedidos[0].content == corpo


def test_envio_tenta_de_novo_uma_vez_em_erro_de_servidor() -> None:
    chamadas: list[int] = []

    def responder(_: httpx.Request) -> httpx.Response:
        chamadas.append(1)
        return httpx.Response(503 if len(chamadas) == 1 else 204)

    resultado = fila.enviar(_cliente_de_envio(responder), fila.endereco_do_envio(URL), TOKEN, b"{}")
    assert resultado is None
    assert len(chamadas) == 2


def test_envio_desiste_depois_de_uma_nova_tentativa() -> None:
    chamadas: list[int] = []

    def responder(_: httpx.Request) -> httpx.Response:
        chamadas.append(1)
        return httpx.Response(500)

    pausas: list[float] = []
    resultado = fila.enviar(
        _cliente_de_envio(responder), fila.endereco_do_envio(URL), TOKEN, b"{}", pausas.append
    )
    assert resultado == "HTTP 500"
    assert len(chamadas) == fila.TENTATIVAS == 2
    assert pausas == [fila.PAUSA_ENTRE_TENTATIVAS]


def test_envio_nao_repete_em_erro_de_cliente() -> None:
    chamadas: list[int] = []

    def responder(_: httpx.Request) -> httpx.Response:
        chamadas.append(1)
        return httpx.Response(401, json={"erro": "sem_autorizacao"})

    resultado = fila.enviar(_cliente_de_envio(responder), fila.endereco_do_envio(URL), TOKEN, b"{}")
    assert resultado == "HTTP 401"
    assert len(chamadas) == 1


def test_redirecionamento_e_falha_e_nao_e_seguido() -> None:
    destinos: list[str] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        destinos.append(str(pedido.url))
        return httpx.Response(302, headers={"location": "https://outro.exemplo/capturar"})

    resultado = fila.enviar(_cliente_de_envio(responder), fila.endereco_do_envio(URL), TOKEN, b"{}")
    assert resultado == "HTTP 302"
    assert len(destinos) == 1
    assert all("outro.exemplo" not in destino for destino in destinos)


def test_erro_de_rede_nao_vaza_token_nem_corpo_da_excecao() -> None:
    def responder(pedido: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"falhou {SEGREDO_NO_ERRO} {pedido.headers['authorization']}")

    resultado = fila.enviar(
        _cliente_de_envio(responder), fila.endereco_do_envio(URL), TOKEN, b"{}", sem_pausa
    )
    assert resultado == "falha de rede (ConnectError)"
    assert TOKEN not in resultado
    assert SEGREDO_NO_ERRO not in resultado


def test_timeout_do_cliente_de_envio_e_de_20_segundos() -> None:
    with fila._cliente_de_envio() as cliente:
        assert cliente.timeout == httpx.Timeout(20.0)
        assert cliente.follow_redirects is False


def _ambiente(**extra: str) -> dict[str, str]:
    return {"WORKER_URL": URL, "FILA_TOKEN": TOKEN, **extra}


def _executar(
    servidor: Servidor,
    envio: object,
    pasta: Path,
    ambiente: dict[str, str] | None = None,
) -> int:
    fontes = httpx.Client(transport=httpx.MockTransport(servidor))
    return fila.executar(
        pasta,
        fontes,
        _cliente_de_envio(envio),
        AGORA,
        _ambiente() if ambiente is None else ambiente,
        pausa=sem_pausa,
    )


def test_execucao_completa_envia_e_grava_o_cache(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    recebidos: list[bytes] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        recebidos.append(pedido.content)
        return httpx.Response(204)

    assert _executar(Servidor(), responder, tmp_path) == fila.CODIGO_OK
    saida = capsys.readouterr()
    assert len(recebidos) == 1
    assert fila.remessa_valida(json.loads(recebidos[0]))
    assert fila.ler_cache(tmp_path) == json.loads(recebidos[0])
    assert TOKEN not in saida.out + saida.err
    assert "fila enviada" in saida.out


def test_execucao_com_fonte_com_falha_envia_e_avisa(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    servidor = Servidor()
    _com_falha(servidor, "lineup")
    assert _executar(servidor, lambda _: httpx.Response(204), tmp_path) == fila.CODIGO_OK
    assert "fontes com problema: lineup" in capsys.readouterr().err


def test_execucao_usa_o_cache_da_remessa_anterior(tmp_path: Path) -> None:
    corpos: list[bytes] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        corpos.append(pedido.content)
        return httpx.Response(204)

    _executar(Servidor(), responder, tmp_path)
    falhando = Servidor()
    _com_falha(falhando, "barra")
    _executar(falhando, responder, tmp_path)
    primeira, segunda = (json.loads(c) for c in corpos)
    assert segunda["fontes"]["barra"] == "falhou"
    assert [n for n in segunda["navios"] if n["situacao"] == "na_barra"] == [
        n for n in primeira["navios"] if n["situacao"] == "na_barra"
    ]


def test_falha_no_envio_nao_atualiza_o_cache(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    codigo = _executar(Servidor(), lambda _: httpx.Response(401), tmp_path)
    saida = capsys.readouterr()
    assert codigo == fila.CODIGO_ENVIO
    assert fila.ler_cache(tmp_path) is None
    assert "HTTP 401" in saida.err
    assert TOKEN not in saida.out + saida.err


@pytest.mark.parametrize(
    ("ambiente", "mensagem"),
    [
        ({"FILA_TOKEN": TOKEN}, "WORKER_URL não definida"),
        ({"WORKER_URL": URL}, "FILA_TOKEN não definido"),
        ({"WORKER_URL": "http://x.exemplo", "FILA_TOKEN": TOKEN}, "WORKER_URL deve ser https"),
        ({"WORKER_URL": URL, "FILA_TOKEN": "com espaço"}, "FILA_TOKEN em formato inválido"),
    ],
)
def test_configuracao_ausente_ou_invalida_para_antes_de_coletar(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    ambiente: dict[str, str],
    mensagem: str,
) -> None:
    servidor = Servidor()
    codigo = _executar(servidor, lambda _: httpx.Response(204), tmp_path, ambiente)
    saida = capsys.readouterr()
    assert codigo == fila.CODIGO_CONFIGURACAO
    assert mensagem in saida.err
    assert servidor.pedidos == []
    assert "com espaço" not in saida.err
    assert TOKEN not in saida.out + saida.err


def test_principal_le_o_ambiente_e_usa_o_cache_indicado(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    servidor = Servidor()
    original = httpx.Client

    def criar(**argumentos: object) -> httpx.Client:
        argumentos["transport"] = httpx.MockTransport(
            lambda pedido: (
                httpx.Response(204) if "/api/interno/fila" in str(pedido.url) else servidor(pedido)
            )
        )
        return original(**argumentos)  # type: ignore[arg-type]

    monkeypatch.setattr(httpx, "Client", criar)
    monkeypatch.setenv("WORKER_URL", URL)
    monkeypatch.setenv("FILA_TOKEN", TOKEN)
    assert fila.principal(["--cache", str(tmp_path / "c")]) == fila.CODIGO_OK
    assert fila.ler_cache(tmp_path / "c") is not None
