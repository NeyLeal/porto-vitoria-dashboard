import re
from pathlib import Path

RAIZ = Path(__file__).parent.parent
TEXTO = (RAIZ / ".github" / "workflows" / "fila.yml").read_text(encoding="utf-8")
PASSO_DE_ENVIO = TEXTO[TEXTO.index("      - name: Enviar a fila") :]


def test_agenda_a_cada_quinze_minutos_fora_do_pico_e_permite_disparo_manual() -> None:
    assert re.findall(r"- cron: \"([^\"]+)\"", TEXTO) == ["4,19,34,49 * * * *"]
    assert "workflow_dispatch:" in TEXTO


def test_nao_usa_gatilhos_de_terceiros() -> None:
    assert not re.search(r"pull_request|issue_comment|workflow_run|push:", TEXTO)


def test_permissoes_vazias_no_topo_e_so_leitura_no_job() -> None:
    assert re.search(r"^permissions: \{\}\s*$", TEXTO, re.MULTILINE)
    assert re.search(r"^    permissions:\s*\n      contents: read\s*$", TEXTO, re.MULTILINE)
    assert TEXTO.count("permissions:") == 2
    assert "write" not in TEXTO
    assert not re.search(r"git (add|commit|push)", TEXTO)


def test_concorrencia_sem_cancelar_e_limite_de_dez_minutos() -> None:
    assert re.search(r"concurrency:\s*\n\s+group: fila\s*\n\s+cancel-in-progress: false", TEXTO)
    assert "timeout-minutes: 10" in TEXTO


def test_so_roda_na_main() -> None:
    assert "if: github.ref == 'refs/heads/main'" in TEXTO


def test_acoes_fixadas_por_sha_completo() -> None:
    usos = re.findall(r"uses: (\S+)", TEXTO)
    assert len(usos) == 3
    assert all(re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", uso) for uso in usos)


def test_checkout_nao_guarda_credenciais() -> None:
    assert re.search(r"actions/checkout@\w+\s*\n\s+with:\s*\n\s+persist-credentials: false", TEXTO)


def test_python_313_e_instalacao_com_hashes_obrigatorios() -> None:
    assert 'python-version: "3.13"' in TEXTO
    assert "python -m pip install --require-hashes -r coletor/requirements.txt" in TEXTO


def test_requirements_do_coletor_tem_hash_em_todos_os_pacotes() -> None:
    texto = (RAIZ / "coletor" / "requirements.txt").read_text(encoding="utf-8")
    pacotes = re.findall(r"^([\w.-]+==\S+) \\$", texto, re.MULTILINE)
    assert pacotes
    for bloco in re.split(r"\n(?=\S)", texto.strip()):
        assert re.search(r"--hash=sha256:[0-9a-f]{64}", bloco), bloco


def test_cache_com_chave_fixa_pelo_nome_e_sem_dados_externos() -> None:
    assert "path: fila-cache" in TEXTO
    assert "key: fila-ultima-${{ github.run_id }}" in TEXTO
    assert "restore-keys: fila-ultima-" in TEXTO
    assert "github.head_ref" not in TEXTO
    assert "github.event" not in TEXTO


def test_token_so_no_env_do_passo_de_envio_e_url_vem_de_variavel() -> None:
    assert TEXTO.count("secrets.FILA_TOKEN") == 1
    assert "FILA_TOKEN: ${{ secrets.FILA_TOKEN }}" in PASSO_DE_ENVIO
    assert "WORKER_URL: ${{ vars.WORKER_URL }}" in PASSO_DE_ENVIO
    assert TEXTO.count("secrets.") == 1
    assert "FILA_TOKEN" not in TEXTO[: TEXTO.index("      - name: Enviar a fila")]


def test_comandos_nao_interpolam_contexto() -> None:
    comandos = "\n".join(re.findall(r"^\s+run: (.*)$", TEXTO, re.MULTILINE))
    assert comandos
    assert "${{" not in comandos
    assert "echo" not in comandos
    assert "-x" not in comandos
    assert comandos.endswith("python -m coletor.fila --cache fila-cache")


def test_cache_da_fila_e_ignorado_pelo_git() -> None:
    linhas = (RAIZ / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "fila-cache/" in linhas


def test_arquivo_de_cobertura_e_ignorado_pelo_git() -> None:
    linhas = (RAIZ / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert ".coverage" in linhas
