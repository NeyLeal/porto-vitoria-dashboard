import re
from pathlib import Path

TEXTO = (Path(__file__).parent.parent / ".github" / "workflows" / "coletar.yml").read_text(
    encoding="utf-8"
)
JOBS = TEXTO[TEXTO.index("\njobs:") :]
COLETAR = JOBS[JOBS.index("  coletar:") : JOBS.index("  encadear:")]
ENCADEAR = JOBS[JOBS.index("  encadear:") :]


def test_agenda_fora_dos_minutos_de_pico_e_permite_disparo_manual() -> None:
    assert re.findall(r"- cron: \"([^\"]+)\"", TEXTO) == ["7,22,37,52 * * * *"]
    assert not re.search(r"cron: \"(0|30|\*/\d+|[^ ]*,(0|30)(,|\s))", TEXTO)
    assert "workflow_dispatch:" in TEXTO


def test_nao_usa_gatilhos_de_terceiros() -> None:
    assert "pull_request" not in TEXTO
    assert "issue_comment" not in TEXTO
    assert "workflow_run" not in TEXTO


def test_tem_exatamente_dois_jobs_coletar_e_encadear() -> None:
    assert re.findall(r"^  (\w+):\s*$", JOBS, re.MULTILINE) == ["coletar", "encadear"]


def test_permissoes_minimas_por_job() -> None:
    assert re.search(r"^permissions:\s*\n\s+contents: read\s*\n\n", TEXTO, re.MULTILINE)
    assert TEXTO.count("permissions:") == 3
    assert TEXTO.count("actions: write") == 1
    assert re.search(r"permissions:\s*\n\s+actions: write\s*\n", ENCADEAR)
    assert "contents:" not in ENCADEAR
    assert re.search(r"permissions:\s*\n\s+contents: write\s*\n", COLETAR)
    assert "actions:" not in COLETAR


def test_timeouts_dos_jobs() -> None:
    assert "timeout-minutes: 10" in COLETAR
    assert "timeout-minutes: 20" in ENCADEAR


def test_concorrencia_agrupa_coletas_sem_cancelar_a_em_andamento() -> None:
    assert re.search(r"concurrency:\s*\n\s+group: coletar\s*\n\s+cancel-in-progress: false", TEXTO)
    assert TEXTO.count("cancel-in-progress") == 1


def test_comandos_nao_interpolam_contexto_externo() -> None:
    blocos = re.findall(r"run: \|\n((?:\s{10,}.*\n?)+)|run: (.*)", TEXTO)
    comandos = "\n".join(a or b for a, b in blocos)
    assert comandos
    assert "${{" not in comandos
    assert "github.event" not in comandos


def test_commit_a_cada_execucao_que_gravou_dados_com_mensagem_padrao() -> None:
    assert "git status --porcelain dados/" in COLETAR
    assert (
        "git commit -m \"chore(dados): coleta $(TZ=America/Sao_Paulo date +'%Y-%m-%d %H:%M')\""
        in COLETAR
    )
    assert re.search(r"if \[ -n \"\$\(git status --porcelain dados/\)\" \]; then", COLETAR)


def test_publica_so_dados_sem_forcar_e_falha_o_job_quando_a_fonte_falha() -> None:
    assert re.search(r"git add (-A )?dados", COLETAR)
    assert "--force" not in TEXTO
    assert "-f " not in TEXTO.replace("-f dados", "")
    assert re.search(r"if: steps\.coleta\.outputs\.codigo != '0'\s*\n\s*run: exit 1", COLETAR)
    assert "actions/checkout@11d5960a326750d5838078e36cf38b85af677262" in COLETAR
    assert not re.search(r"uses: \S+@v\d", TEXTO)


def test_coletar_nao_espera_nem_dispara_a_proxima_coleta() -> None:
    assert "sleep" not in COLETAR
    assert "gh workflow run" not in COLETAR
    assert "epoca: ${{ steps.inicio.outputs.epoca }}" in COLETAR
    assert COLETAR.index("id: inicio") < COLETAR.index("- name: Baixar")
    assert COLETAR.index("- name: Publicar") < COLETAR.index("- name: Falhar")


def test_encadear_depende_da_coleta_roda_mesmo_com_falha_e_respeita_a_chave() -> None:
    assert "needs: coletar" in ENCADEAR
    assert "if: always() && vars.COLETA_ENCADEADA != 'false'" in ENCADEAR
    assert "- name: Agendar a próxima coleta (espera 15 min)" in ENCADEAR
    assert "actions/checkout" not in ENCADEAR
    assert "setup-python" not in ENCADEAR
    assert "GH_TOKEN: ${{ github.token }}" in ENCADEAR
    assert "INICIO: ${{ needs.coletar.outputs.epoca }}" in ENCADEAR
    assert "INICIO + 900" in ENCADEAR
    assert "gh workflow run coletar --ref main" in ENCADEAR


def test_encadeamento_nao_dispara_com_outra_coleta_em_fila_ou_rodando() -> None:
    assert "for estado in queued in_progress" in ENCADEAR
    assert 'gh run list --workflow coletar --status "$estado"' in ENCADEAR
    assert "databaseId != ${RUN_ID}" in ENCADEAR
    assert 'if [ "$pendentes" -eq 0 ]' in ENCADEAR


def test_coverage_ignorado_e_nao_rastreado() -> None:
    raiz = Path(__file__).parent.parent
    linhas = (raiz / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert ".coverage" in linhas
