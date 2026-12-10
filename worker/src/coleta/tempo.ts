import { formatarData } from "../http.ts";

const DATA_BR = /(\d{2})\/(\d{2})\/(\d{4})\D{0,12}?(\d{2}):(\d{2})(?::(\d{2}))?/;
const DATA_BR_GLOBAL = new RegExp(DATA_BR.source, "g");
const DATA_ISO = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/;
const SUFIXO_FUSO = "-03:00";

function dois(valor: number): string {
  return String(valor).padStart(2, "0");
}

function montar(partes: (string | undefined)[]): string | null {
  const [ano, mes, dia, hora, minuto, segundo] = partes;
  if (
    ano === undefined ||
    mes === undefined ||
    dia === undefined ||
    hora === undefined ||
    minuto === undefined
  ) {
    return null;
  }
  const valores = [Number(ano), Number(mes), Number(dia), Number(hora), Number(minuto), Number(segundo ?? 0)];
  const [a, m, d, h, mi, s] = valores as [number, number, number, number, number, number];
  if (a < 1) {
    return null;
  }
  const referencia = new Date(0);
  referencia.setUTCFullYear(a, m - 1, d);
  referencia.setUTCHours(h, mi, s, 0);
  const conferido =
    referencia.getUTCFullYear() === a &&
    referencia.getUTCMonth() === m - 1 &&
    referencia.getUTCDate() === d &&
    referencia.getUTCHours() === h &&
    referencia.getUTCMinutes() === mi &&
    referencia.getUTCSeconds() === s;
  if (!conferido) {
    return null;
  }
  return `${ano}-${dois(m)}-${dois(d)}T${dois(h)}:${dois(mi)}:${dois(s)}${SUFIXO_FUSO}`;
}

function deDataBr(encontrado: RegExpMatchArray): string | null {
  const [, dia, mes, ano, hora, minuto, segundo] = encontrado;
  return montar([ano, mes, dia, hora, minuto, segundo]);
}

export function dataBrParaIso(texto: string | null): string | null {
  if (texto === null || texto === "") {
    return null;
  }
  const encontrado = DATA_BR.exec(texto);
  return encontrado === null ? null : deDataBr(encontrado);
}

export function dataServidorParaIso(texto: string | null): string | null {
  if (texto === null || texto === "") {
    return null;
  }
  const encontrado = DATA_ISO.exec(texto);
  return encontrado === null ? null : montar(encontrado.slice(1));
}

export function datasBrParaIso(texto: string): string[] {
  const resultado: string[] = [];
  for (const encontrado of texto.matchAll(DATA_BR_GLOBAL)) {
    const convertido = deDataBr(encontrado);
    if (convertido !== null) {
      resultado.push(convertido);
    }
  }
  return resultado;
}

export function paraIso(momento: Date): string {
  return formatarData(momento.getTime());
}

export function dataDoDia(momento: Date): string {
  return paraIso(momento).slice(0, 10);
}

export function emMilissegundos(iso: string): number {
  return Date.parse(iso);
}
