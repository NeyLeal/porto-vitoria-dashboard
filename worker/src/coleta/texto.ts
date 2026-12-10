import { removerControles, truncar } from "../normalizar.ts";

export const MAXIMO_TEXTO = 300;

const ESPACOS = /\s+/g;
const ENTIDADE = /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z][a-z0-9]{1,8});/gi;
const QUANTIDADE = /^(-?\d+(?:[.,]\d+)*)\s*([A-Za-z]+)?$/;
const MILHAR = /^-?\d{1,3}(?:\.\d{3})+$/;
const DECIMAL = /^-?\d{1,20}(?:\.\d{1,20})?$/;
const SO_NUMERICO = /^[\d./\s-]+$/;
const NUMERICO_FINAL = /^[\d./-]*\d[\d./-]*$/;
const AUSENTES = new Set(["", "-", ".", "-/", "/"]);

const NOMES_LATIN1 =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml";

const PRIMEIRO_LATIN1 = 160;

const ENTIDADES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ...NOMES_LATIN1.split(" ").map((nome, indice): [string, string] => [
    nome,
    String.fromCodePoint(PRIMEIRO_LATIN1 + indice),
  ]),
]);

const TERMINAIS: readonly (readonly [string, string])[] = [
  ["tvv", "TVV"],
  ["portocel", "Barra do Riacho/Portocel"],
  ["barra do riacho", "Barra do Riacho/Portocel"],
  ["tabr", "Barra do Riacho/Portocel"],
  ["paul", "Paul"],
  ["portmac", "Paul"],
  ["capuaba", "Capuaba"],
  ["cpvv", "CPVV"],
  ["companhia portuaria vila velha", "CPVV"],
  ["atalaia", "Atalaia"],
  ["prysmian", "Prysmian"],
  ["sao torquato", "São Torquato"],
  ["vitoria", "Vitória"],
];

function colapsar(texto: string): string {
  return texto.replace(ESPACOS, " ");
}

function semTags(bruto: string): string {
  let saida = "";
  let posicao = 0;
  for (;;) {
    const abre = bruto.indexOf("<", posicao);
    if (abre === -1) {
      break;
    }
    const fecha = bruto.indexOf(">", abre + 1);
    if (fecha === -1) {
      break;
    }
    saida += bruto.slice(posicao, abre);
    posicao = fecha + 1;
  }
  return saida + bruto.slice(posicao);
}

function entidadeDecodificada(original: string, corpo: string): string {
  if (corpo.startsWith("#")) {
    const hexadecimal = corpo[1] === "x" || corpo[1] === "X";
    const codigo = Number.parseInt(corpo.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
    const valido =
      Number.isInteger(codigo) && codigo > 0 && codigo <= 0x10ffff && !(codigo >= 0xd800 && codigo <= 0xdfff);
    return valido ? String.fromCodePoint(codigo) : original;
  }
  return ENTIDADES.get(corpo) ?? original;
}

function decodificarEntidades(texto: string): string {
  return texto.replace(ENTIDADE, entidadeDecodificada);
}

export function textoLimpo(bruto: string): string {
  return colapsar(decodificarEntidades(semTags(bruto)).replaceAll(" ", " ")).trim();
}

export function ouNulo(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  const colapsado = colapsar(valor.replaceAll(" ", " "));
  const limpo = colapsar(removerControles(colapsado)).trim();
  if (AUSENTES.has(limpo)) {
    return null;
  }
  return truncar(limpo, MAXIMO_TEXTO);
}

export function semPontoFinal(valor: string | null): string | null {
  if (valor === null) {
    return null;
  }
  const limpo = valor.trim();
  return ouNulo(limpo.endsWith(".") ? limpo.slice(0, -1) : limpo);
}

function aparar(texto: string): string {
  let fim = texto.length;
  while (fim > 0 && (texto[fim - 1] === "." || texto[fim - 1] === " ")) {
    fim -= 1;
  }
  return texto.slice(0, fim);
}

function semSufixoNumerico(texto: string): string {
  let inicio = texto.length;
  while (inicio > 0 && !/\s/.test(texto[inicio - 1] ?? "")) {
    inicio -= 1;
  }
  if (inicio === 0 || inicio === texto.length || !NUMERICO_FINAL.test(texto.slice(inicio))) {
    return texto;
  }
  let fim = inicio;
  while (fim > 0 && /\s/.test(texto[fim - 1] ?? "")) {
    fim -= 1;
  }
  return texto.slice(0, fim);
}

export function normalizarEmpresa(valor: string | null): string | null {
  let limpo = ouNulo(valor);
  if (limpo === null || SO_NUMERICO.test(limpo)) {
    return null;
  }
  let anterior: string | null = null;
  while (limpo !== anterior) {
    anterior = limpo;
    limpo = semSufixoNumerico(aparar(limpo));
  }
  return ouNulo(aparar(limpo));
}

export function decimalFinito(valor: unknown): number | null {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : null;
  }
  if (typeof valor !== "string") {
    return null;
  }
  const candidato = valor.trim();
  if (!DECIMAL.test(candidato)) {
    return null;
  }
  const convertido = Number(candidato);
  return Number.isFinite(convertido) ? convertido : null;
}

export function numero(valor: string | null): number | null {
  const limpo = ouNulo(valor);
  if (limpo === null) {
    return null;
  }
  return decimalFinito(MILHAR.test(limpo) ? limpo.replaceAll(".", "") : limpo.replaceAll(",", "."));
}

export function quantidadeEUnidade(valor: string): { quantidade: number | null; unidade: string | null } {
  const limpo = ouNulo(valor);
  const encontrado = limpo === null ? null : QUANTIDADE.exec(limpo);
  if (encontrado === null) {
    return { quantidade: null, unidade: null };
  }
  const unidade = encontrado[2];
  return {
    quantidade: numero(encontrado[1] ?? null),
    unidade: unidade === undefined ? null : unidade.toLowerCase(),
  };
}

export function semAcentos(valor: string): string {
  return valor.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export function chaveNome(valor: string | null): string {
  if (valor === null) {
    return "";
  }
  return colapsar(semAcentos(valor)).trim();
}

export function terminalPorCais(cais: string | null): string {
  const chave = chaveNome(cais);
  for (const [trecho, terminal] of TERMINAIS) {
    if (chave.includes(trecho)) {
      return terminal;
    }
  }
  return "Outros";
}
