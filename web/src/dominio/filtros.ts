import type { Carga, Navio } from '../dados/tipos';
import { normalizarTexto } from './texto';

export interface FiltrosCategoria {
  terminal: string | null;
  carga: string | null;
  sentido: string | null;
  empresa: string | null;
}

export type Filtros = FiltrosCategoria;

export interface ComEmpresas {
  agencia: string | null;
  operador: string | null;
}

export const FILTROS_INICIAIS: Filtros = { terminal: null, carga: null, sentido: null, empresa: null };

function cargasCorrespondentes(cargas: readonly Carga[], filtros: Pick<FiltrosCategoria, 'carga' | 'sentido'>): Carga[] {
  return cargas.filter(
    (carga) =>
      (filtros.carga === null || carga.mercadoria === filtros.carga) &&
      (filtros.sentido === null || carga.operacao === filtros.sentido),
  );
}

function correspondeTerminal(terminal: string | null, filtros: FiltrosCategoria): boolean {
  return filtros.terminal === null || terminal === filtros.terminal;
}

function correspondeCargas(cargas: readonly Carga[], filtros: FiltrosCategoria): boolean {
  if (filtros.carga === null && filtros.sentido === null) {
    return true;
  }
  return cargasCorrespondentes(cargas, filtros).length > 0;
}

function buscaNormalizada(busca: string | null): string {
  return busca === null ? '' : normalizarTexto(busca);
}

function contemBusca(valor: string | null, alvo: string): boolean {
  return valor !== null && normalizarTexto(valor).includes(alvo);
}

function correspondeEmpresa(item: ComEmpresas, alvo: string): boolean {
  return alvo === '' || contemBusca(item.agencia, alvo) || contemBusca(item.operador, alvo);
}

export function filtrarNavios(navios: readonly Navio[], filtros: FiltrosCategoria): Navio[] {
  const alvo = buscaNormalizada(filtros.empresa);
  return navios.filter(
    (navio) =>
      correspondeTerminal(navio.terminal, filtros) &&
      correspondeCargas(navio.cargas, filtros) &&
      correspondeEmpresa(navio, alvo),
  );
}

export interface OpcoesFiltro {
  terminais: string[];
  cargas: string[];
  sentidos: string[];
  empresas: string[];
}

interface ItemParaOpcoes extends Partial<ComEmpresas> {
  terminal: string | null;
  cargas: readonly Carga[];
}

function ordenar(valores: Set<string>): string[] {
  return [...valores].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function opcoesDeFiltro(itens: readonly ItemParaOpcoes[]): OpcoesFiltro {
  const terminais = new Set<string>();
  const cargas = new Set<string>();
  const sentidos = new Set<string>();
  const empresas = new Set<string>();
  for (const item of itens) {
    if (item.terminal !== null) {
      terminais.add(item.terminal);
    }
    for (const empresa of [item.agencia, item.operador]) {
      if (empresa !== undefined && empresa !== null) {
        empresas.add(empresa);
      }
    }
    for (const carga of item.cargas) {
      if (carga.mercadoria !== null) {
        cargas.add(carga.mercadoria);
      }
      if (carga.operacao !== null) {
        sentidos.add(carga.operacao);
      }
    }
  }
  return {
    terminais: ordenar(terminais),
    cargas: ordenar(cargas),
    sentidos: ordenar(sentidos),
    empresas: ordenar(empresas),
  };
}
