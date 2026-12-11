import pytest

from coletor.normalizacao import (
    chave_nome,
    normalizar_empresa,
    numero,
    ou_nulo,
    quantidade_e_unidade,
    sem_ponto_final,
    terminal_por_cais,
    texto_limpo,
)


@pytest.mark.parametrize("bruto", [None, "", "   ", "-", ".", "-/", "\xa0"])
def test_valores_ausentes_viram_nulo(bruto: str | None) -> None:
    assert ou_nulo(bruto) is None


def test_texto_limpo_remove_tags_entidades_e_espacos_repetidos() -> None:
    assert texto_limpo("<b>TVV&nbsp; TERMINAL</b>  &amp; <i>X</i>") == "TVV TERMINAL & X"


def test_ponto_final_unico_e_removido() -> None:
    assert sem_ponto_final("LTDA..") == "LTDA."
    assert sem_ponto_final("Vitoria.") == "Vitoria"
    assert sem_ponto_final(".") is None
    assert sem_ponto_final(None) is None


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("2000", 2000),
        ("9.664", 9664),
        ("25.174", 25174),
        ("1.141", 1141),
        ("12,5", 12.5),
        ("59.64", 59.64),
        ("-", None),
        ("abc", None),
        (None, None),
    ],
)
def test_numero_sem_separador_de_milhar(bruto: str | None, esperado: float | None) -> None:
    assert numero(bruto) == esperado


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("2000 T", (2000, "t")),
        ("1141 Un", (1141, "un")),
        ("", (None, None)),
        ("-", (None, None)),
        ("texto livre", (None, None)),
        ("500", (500, None)),
    ],
)
def test_quantidade_e_unidade(bruto: str, esperado: tuple[float | None, str | None]) -> None:
    assert quantidade_e_unidade(bruto) == esperado


@pytest.mark.parametrize(
    ("cais", "terminal"),
    [
        ("Vitoria", "Vitória"),
        ("Cais de Vitória", "Vitória"),
        ("Capuaba", "Capuaba"),
        ("Cais de Capuaba - (TVV)", "TVV"),
        ("Terminal TVV", "TVV"),
        ("Terminal Paul / VPORTS", "Paul"),
        ("Cais de Paul - (PORTMAC)", "Paul"),
        ("207 - Dolfins Paul (Carga Geral)", "Paul"),
        ("PORTOCEL", "Barra do Riacho/Portocel"),
        ("Barra do Riacho", "Barra do Riacho/Portocel"),
        ("501 - Norte - TABR - (Granel Liquido)", "Barra do Riacho/Portocel"),
        ("Companhia Portuária Vila Velha - CPVV", "CPVV"),
        ("Dolfins Atalaia", "Atalaia"),
        ("Prysmian", "Prysmian"),
        ("Terminal São Torquato", "São Torquato"),
        ("Terminal Ilha Principe (Flexibrás)", "Outros"),
        ("Terminal de Bento Ferreira (Zemax)", "Outros"),
        (None, "Outros"),
        ("", "Outros"),
    ],
)
def test_terminal_amigavel_derivado_do_cais(cais: str | None, terminal: str) -> None:
    assert terminal_por_cais(cais) == terminal


def test_chave_de_nome_ignora_acento_caixa_e_espacos() -> None:
    assert chave_nome("  MACAÉ  ") == chave_nome("Macae")
    assert chave_nome(None) == ""


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        (
            "MSC MEDITERRANEAN SHIPPING DO BRASIL LTDA 02.378.779/0009-66",
            "MSC MEDITERRANEAN SHIPPING DO BRASIL LTDA",
        ),
        ("TRANSHIPPING AGENCIAMENTO MARITIMO LTDA.", "TRANSHIPPING AGENCIAMENTO MARITIMO LTDA"),
        ("MULTILIFT OPERADOR PORTUÁRIO LTDA", "MULTILIFT OPERADOR PORTUÁRIO LTDA"),
        ("MULTILIFT LOGÍSTICA LTDA", "MULTILIFT LOGÍSTICA LTDA"),
        ("  ACME   LTDA  ", "ACME LTDA"),
        ("ACME LTDA 123", "ACME LTDA"),
        ("ACME LTDA. 02.378.779/0009-66", "ACME LTDA"),
        ("ACME 2 LTDA", "ACME 2 LTDA"),
        ("02.378.779/0009-66", None),
        ("12345", None),
        (".", None),
        ("", None),
        (None, None),
    ],
)
def test_normalizar_empresa(bruto: str | None, esperado: str | None) -> None:
    assert normalizar_empresa(bruto) == esperado
    assert normalizar_empresa(esperado) == esperado
