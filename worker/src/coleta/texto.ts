import { removerControles, truncar } from "../normalizar.ts";

export const MAXIMO_TEXTO = 120;

const ESPACOS = /\s+/g;
const ENTIDADE = /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z][a-z0-9]{1,8});/gi;
const MILHAR_PONTO = /^\d{1,3}(?:\.\d{3})+$/;
const MILHAR_VIRGULA = /^\d{1,3}(?:,\d{3})+$/;
const SO_DIGITOS = /^\d{1,15}$/;
const AUSENTES = new Set(["", "-", "."]);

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
    saida += `${bruto.slice(posicao, abre)} `;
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

export function textoLimpo(bruto: string): string {
  const decodificado = semTags(bruto).replace(ENTIDADE, entidadeDecodificada).replace(/[<>]/g, "");
  const espacado = colapsar(decodificado.replaceAll(" ", " "));
  return colapsar(removerControles(espacado)).trim();
}

export function textoSeguro(bruto: string): string | null {
  const limpo = textoLimpo(bruto);
  if (AUSENTES.has(limpo)) {
    return null;
  }
  return truncar(limpo, MAXIMO_TEXTO);
}

function inteiroFinito(texto: string): number | null {
  const valor = Number(texto);
  return Number.isFinite(valor) && valor >= 0 ? valor : null;
}

export function inteiroComPonto(bruto: string): number | null {
  const texto = textoLimpo(bruto);
  if (SO_DIGITOS.test(texto)) {
    return inteiroFinito(texto);
  }
  return MILHAR_PONTO.test(texto) ? inteiroFinito(texto.replaceAll(".", "")) : null;
}

export function inteiroComSinal(bruto: string): number | null {
  const texto = textoLimpo(bruto);
  if (!texto.startsWith("-")) {
    return inteiroComPonto(texto);
  }
  const valor = inteiroComPonto(texto.slice(1).trim());
  return valor === null || valor === 0 ? valor : -valor;
}

export function inteiroComVirgula(bruto: string): number | null {
  const texto = textoLimpo(bruto);
  if (SO_DIGITOS.test(texto)) {
    return inteiroFinito(texto);
  }
  return MILHAR_VIRGULA.test(texto) ? inteiroFinito(texto.replaceAll(",", "")) : null;
}

export function semAcentos(valor: string): string {
  return valor.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}
