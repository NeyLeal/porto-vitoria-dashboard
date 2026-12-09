import re
from pathlib import Path

TEXTO = (Path(__file__).parent.parent / ".github" / "workflows" / "coletar.yml").read_text(
    encoding="utf-8"
)


def test_agenda_fora_dos_minutos_de_pico_e_permite_disparo_manual() -> None:
    assert re.findall(r"- cron: \"([^\"]+)\"", TEXTO) == ["7,22,37,52 * * * *"]
    assert not re.search(r"cron: \"(0|30|\*/\d+|[^ ]*,(0|30)(,|\s))", TEXTO)
    assert "workflow_dispatch:" in TEXTO


def test_nao_usa_gatilhos_de_terceiros() -> None:
    assert "pull_request" not in TEXTO
    assert "issue_comment" not in TEXTO
    assert "workflow_run" not in TEXTO


def test_permissoes_minimas_e_concorrencia_sem_cancelar() -> None:
    assert re.search(r"^permissions:\s*\n\s+contents: write\s*$", TEXTO, re.MULTILINE)
    assert TEXTO.count("permissions:") == 1
    assert "cancel-in-progress: false" in TEXTO
    assert "timeout-minutes: 25" in TEXTO


def test_concorrencia_agrupa_coletas_sem_cancelar_a_em_andamento() -> None:
    assert re.search(r"concurrency:\s*\n\s+group: coletar\s*\n\s+cancel-in-progress: false", TEXTO)


def test_comandos_nao_interpolam_contexto_externo() -> None:
    blocos = re.findall(r"run: \|\n((?:\s{10,}.*\n?)+)|run: (.*)", TEXTO)
    comandos = "\n".join(a or b for a, b in blocos)
    assert comandos
    assert "${{" not in comandos
    assert "github.event" not in comandos


def test_commit_a_cada_execucao_que_gravou_dados_com_mensagem_padrao() -> None:
    assert "git status --porcelain dados/" in TEXTO
    assert (
        "git commit -m \"chore(dados): coleta $(TZ=America/Sao_Paulo date +'%Y-%m-%d %H:%M')\""
        in TEXTO
    )
    assert re.search(r"if \[ -n \"\$\(git status --porcelain dados/\)\" \]; then", TEXTO)


def test_publica_so_dados_sem_forcar_e_falha_o_job_quando_a_fonte_falha() -> None:
    assert "git status --porcelain dados/" in TEXTO
    assert re.search(r"git add (-A )?dados", TEXTO)
    assert "--force" not in TEXTO
    assert "-f " not in TEXTO.replace("-f dados", "")
    assert re.search(r"if: steps\.coleta\.outputs\.codigo != '0'\s*\n\s*run: exit 1", TEXTO)
    assert "actions/checkout@11d5960a326750d5838078e36cf38b85af677262" in TEXTO
    assert not re.search(r"uses: \S+@v\d", TEXTO)


def test_encadeia_a_proxima_coleta_mesmo_com_falha_e_respeita_a_chave() -> None:
    passo = TEXTO.split("- name: Encadear a próxima coleta")[1].split("- name: Falhar")[0]
    assert "if: always() && vars.COLETA_ENCADEADA != 'false'" in passo
    assert "GH_TOKEN: ${{ github.token }}" in passo
    assert "gh workflow run coletar --ref main" in passo
    assert "INICIO + 900" in passo
    assert TEXTO.index("- name: Encadear") < TEXTO.index("- name: Falhar")


def test_encadeamento_nao_dispara_com_outra_coleta_em_fila_ou_rodando() -> None:
    passo = TEXTO.split("- name: Encadear a próxima coleta")[1].split("- name: Falhar")[0]
    assert "for estado in queued in_progress" in passo
    assert 'gh run list --workflow coletar --status "$estado"' in passo
    assert "databaseId != ${RUN_ID}" in passo
    assert 'if [ "$pendentes" -eq 0 ]' in passo


def test_inicio_do_job_e_registrado_antes_do_encadeamento() -> None:
    assert TEXTO.index("id: inicio") < TEXTO.index("- name: Baixar")
    assert "steps.inicio.outputs.epoca" in TEXTO


def test_coverage_ignorado_e_nao_rastreado() -> None:
    raiz = Path(__file__).parent.parent
    linhas = (raiz / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert ".coverage" in linhas
