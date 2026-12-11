import { MAXIMO_TEXTO, textoLimpo } from "./texto.ts";
import { truncar } from "../normalizar.ts";

const TERMINAIS = new Map<string, string>([
  ["P. Mole", "Praia Mole"],
  ["Vitoria", "Vitória"],
]);

const PREFIXO_BERCO = "VIX";
const SEPARADOR_BERCO = " - ";

export function navioDe(h2Bruto: string, nomeSce: string): string {
  const quebra = h2Bruto.indexOf("<br");
  const primeiraLinha = textoLimpo(quebra === -1 ? h2Bruto : h2Bruto.slice(0, quebra)).toUpperCase();
  let nome = primeiraLinha;
  const voyage = nome.indexOf(" VOY ");
  if (voyage !== -1) {
    nome = nome.slice(0, voyage);
  }
  const parenteses = nome.indexOf("(");
  if (parenteses !== -1) {
    nome = nome.slice(0, parenteses);
  }
  const limpo = nome.replace(/\s+/g, " ").trim();
  return limpo === "" ? nomeSce : truncar(limpo, MAXIMO_TEXTO);
}

export function bercoETerminal(texto: string | null): { berco: string | null; terminal: string | null } {
  if (texto === null) {
    return { berco: null, terminal: null };
  }
  const separador = texto.indexOf(SEPARADOR_BERCO);
  const codigo = separador === -1 ? texto : texto.slice(0, separador);
  const resto = separador === -1 ? null : texto.slice(separador + SEPARADOR_BERCO.length).trim();
  const semPrefixo = codigo.startsWith(PREFIXO_BERCO) ? codigo.slice(PREFIXO_BERCO.length) : codigo;
  const berco = semPrefixo.trim() === "" ? null : semPrefixo.trim();
  const terminal = resto === null || resto === "" ? null : (TERMINAIS.get(resto) ?? resto);
  return { berco, terminal };
}
