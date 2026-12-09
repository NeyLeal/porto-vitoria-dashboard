import json
from pathlib import Path

import pytest

from coletor import armazenamento
from coletor.armazenamento import (
    ArmazenamentoInvalido,
    Estado,
    arquivos_do_estado,
    carregar,
    gravar_alterados,
    gravar_atomico,
    sem_campos_volateis,
    serializar,
)


def test_serializacao_e_deterministica_com_acentos() -> None:
    conteudo = {"b": 1, "a": "Macaé", "c": None}
    saida = serializar(conteudo)
    assert saida == serializar({"c": None, "a": "Macaé", "b": 1})
    assert saida.endswith(b"\n")
    assert "Macaé".encode() in saida
    assert json.loads(saida) == conteudo


def test_gravacao_atomica_nao_deixa_temporarios(tmp_path: Path) -> None:
    alvo = tmp_path / "x" / "arquivo.json"
    gravar_atomico(alvo, b"{}\n")
    assert alvo.read_bytes() == b"{}\n"
    assert [p.name for p in alvo.parent.iterdir()] == ["arquivo.json"]


def test_falha_na_troca_preserva_arquivo_antigo(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    alvo = tmp_path / "arquivo.json"
    alvo.write_bytes(b"antigo")

    def falhar(*_: object) -> None:
        raise OSError("disco")

    monkeypatch.setattr(armazenamento.os, "replace", falhar)
    with pytest.raises(OSError, match="disco"):
        gravar_atomico(alvo, b"novo")
    assert alvo.read_bytes() == b"antigo"
    assert [p.name for p in tmp_path.iterdir()] == ["arquivo.json"]


def test_gravar_alterados_so_escreve_o_que_mudou(tmp_path: Path) -> None:
    arquivos = {"agora.json": {"versao": 1}, "visitas/2026-12.json": {"versao": 1}}
    assert gravar_alterados(tmp_path, arquivos) == ["agora.json", "visitas/2026-12.json"]
    assert gravar_alterados(tmp_path, arquivos) == []
    arquivos["agora.json"] = {"versao": 2}
    assert gravar_alterados(tmp_path, arquivos) == ["agora.json"]


def test_carregar_ida_e_volta(tmp_path: Path) -> None:
    estado = Estado(
        agora={"versao": 1},
        visitas={"2026-12": {"versao": 1}},
        bercos={"2026-12": {"versao": 1}},
        diario={"2026": {"versao": 1}},
        coleta={"versao": 1},
        indice={"versao": 1},
    )
    gravar_alterados(tmp_path, arquivos_do_estado(estado))
    assert carregar(tmp_path) == estado


def test_pasta_inexistente_gera_estado_vazio(tmp_path: Path) -> None:
    assert carregar(tmp_path / "nada") == Estado()


def test_arquivos_fora_do_padrao_sao_ignorados(tmp_path: Path) -> None:
    (tmp_path / "visitas").mkdir()
    (tmp_path / "visitas" / "../visitas/lixo.txt").write_text("x")
    (tmp_path / "visitas" / "2026-12.json").write_text("{}")
    assert list(carregar(tmp_path).visitas) == ["2026-12"]


@pytest.mark.parametrize("conteudo", ["{quebrado", "[1]", ""])
def test_arquivo_corrompido_levanta_erro(tmp_path: Path, conteudo: str) -> None:
    (tmp_path / "agora.json").write_text(conteudo)
    with pytest.raises(ArmazenamentoInvalido):
        carregar(tmp_path)


def test_campos_volateis_sao_mascarados_sem_alterar_o_original() -> None:
    arquivos = {
        "agora.json": {"coletado_em": "a", "fonte_atualizada_em": "b", "x": 1},
        "coleta.json": {
            "ultima_coleta": "c",
            "fontes": {"lineup": {"ultimo_ok": "d", "status": "ok"}},
        },
        "visitas/2026-12.json": {"visitas": [{"duv": "1", "visto_ultimo_em": "e"}]},
    }
    limpos = sem_campos_volateis(arquivos)
    assert limpos["agora.json"] == {"x": 1}
    assert limpos["coleta.json"] == {"fontes": {"lineup": {"status": "ok"}}}
    assert limpos["visitas/2026-12.json"] == {"visitas": [{"duv": "1"}]}
    assert arquivos["agora.json"]["coletado_em"] == "a"
