import { formatarData } from "../http.ts";

const DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DATA_E_TURNO = /^\d{2}\/\d{2}\/\d{4} - \d{2}h$/;
const TURNO = /^\d{2}h$/;

function dois(valor: number): string {
  return String(valor).padStart(2, "0");
}

function dataValida(ano: number, mes: number, dia: number): boolean {
  if (ano < 1 || mes < 1 || mes > 12 || dia < 1) {
    return false;
  }
  const referencia = new Date(0);
  referencia.setUTCFullYear(ano, mes - 1, dia);
  return (
    referencia.getUTCFullYear() === ano && referencia.getUTCMonth() === mes - 1 && referencia.getUTCDate() === dia
  );
}

function montarData(ano: number, mes: number, dia: number): string | null {
  return dataValida(ano, mes, dia) ? `${String(ano).padStart(4, "0")}-${dois(mes)}-${dois(dia)}` : null;
}

export function dataBrParaIso(texto: string): string | null {
  const encontrado = DATA_BR.exec(texto.trim());
  if (encontrado === null) {
    return null;
  }
  return montarData(Number(encontrado[3]), Number(encontrado[2]), Number(encontrado[1]));
}

export function eDataComTurno(texto: string): boolean {
  return DATA_E_TURNO.test(texto);
}

export function eTurno(texto: string): boolean {
  return TURNO.test(texto);
}

export function paraIso(momento: Date): string {
  return formatarData(momento.getTime());
}

export function dataDoDia(momento: Date): string {
  return paraIso(momento).slice(0, 10);
}

export function diaParaData(dia: number, referencia: Date): string | null {
  const hoje = dataDoDia(referencia);
  let ano = Number(hoje.slice(0, 4));
  let mes = Number(hoje.slice(5, 7));
  const diaDeHoje = Number(hoje.slice(8, 10));
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return null;
  }
  if (dia > diaDeHoje) {
    mes -= 1;
    if (mes === 0) {
      mes = 12;
      ano -= 1;
    }
  }
  return montarData(ano, mes, dia);
}
