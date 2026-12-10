import { contarCaracteres } from "../normalizar.ts";
import { MAXIMO_TEXTO } from "./texto.ts";
import { LayoutMudou } from "./tipos.ts";
import type { Berco, EventoAgenda, NavioLineup, PaginaPcn } from "./tipos.ts";

export const MAXIMO_NAVIOS_PCN = 500;
export const MAXIMO_CARGAS_POR_NAVIO = 50;
export const MAXIMO_LINHAS_LINEUP = 1000;
export const MAXIMO_BERCOS = 500;
export const MAXIMO_EVENTOS_AGENDA = 5000;
export const MAXIMO_AGORA_BYTES = 1572864;

const MAXIMA_PROFUNDIDADE = 6;
const CARACTERE_INVALIDO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

function validarValor(valor: unknown, profundidade: number): void {
  if (valor === null || typeof valor === "boolean") {
    return;
  }
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) {
      throw new LayoutMudou("número inválido");
    }
    return;
  }
  if (typeof valor === "string") {
    if ((valor.length > MAXIMO_TEXTO && contarCaracteres(valor) > MAXIMO_TEXTO) || CARACTERE_INVALIDO.test(valor)) {
      throw new LayoutMudou("texto inválido");
    }
    return;
  }
  if (typeof valor !== "object" || profundidade > MAXIMA_PROFUNDIDADE) {
    throw new LayoutMudou("valor inválido");
  }
  for (const item of Object.values(valor)) {
    validarValor(item, profundidade + 1);
  }
}

function limitar(quantidade: number, maximo: number): void {
  if (quantidade > maximo) {
    throw new LayoutMudou("itens demais");
  }
}

export function validarPaginaPcn(pagina: PaginaPcn): PaginaPcn {
  limitar(pagina.navios.length, MAXIMO_NAVIOS_PCN);
  for (const navio of pagina.navios) {
    limitar(navio.cargas.length, MAXIMO_CARGAS_POR_NAVIO);
    if (navio.identificador === null && navio.duv === null) {
      throw new LayoutMudou("navio sem identificação");
    }
  }
  validarValor(pagina, 0);
  return pagina;
}

export function validarLineup(linhas: NavioLineup[]): NavioLineup[] {
  limitar(linhas.length, MAXIMO_LINHAS_LINEUP);
  for (const linha of linhas) {
    limitar(linha.cargas.length, MAXIMO_CARGAS_POR_NAVIO);
  }
  validarValor(linhas, 0);
  return linhas;
}

export function validarBercos(bercos: Berco[]): Berco[] {
  limitar(bercos.length, MAXIMO_BERCOS);
  validarValor(bercos, 0);
  return bercos;
}

export function validarAgenda(eventos: EventoAgenda[]): EventoAgenda[] {
  limitar(eventos.length, MAXIMO_EVENTOS_AGENDA);
  validarValor(eventos, 0);
  return eventos;
}

export function cabeNoLimite(texto: string): boolean {
  if (texto.length * 3 <= MAXIMO_AGORA_BYTES) {
    return true;
  }
  return new TextEncoder().encode(texto).length <= MAXIMO_AGORA_BYTES;
}
