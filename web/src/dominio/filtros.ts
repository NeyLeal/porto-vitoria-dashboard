import type { Carga, Navio, Visita } from '../dados/tipos';
import { diaDoInstante, type PeriodoId } from './periodo';

export interface FiltrosCategoria {
  terminal: string | null;
  carga: string | null;
  sentido: string | null;
}

export interface Filtros extends FiltrosCategoria {
  periodo: PeriodoId;
}

export const FILTROS_INICIAIS: Filtros = { periodo: '30', terminal: null, carga: null, sentido: null };

export function temFiltroDeCategoria(filtros: FiltrosCategoria): boolean {
  return filtros.terminal !== null || filtros.carga !== null || filtros.sentido !== null;
}

export function cargasCorrespondentes(cargas: readonly Carga[], filtros: FiltrosCategoria): Carga[] {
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

export function filtrarNavios(navios: readonly Navio[], filtros: FiltrosCategoria): Navio[] {
  return navios.filter(
    (navio) => correspondeTerminal(navio.terminal, filtros) && correspondeCargas(navio.cargas, filtros),
  );
}

export function diaDaVisita(visita: Visita): string | null {
  return diaDoInstante(visita.atracou ?? visita.visto_primeiro_em);
}

export function filtrarVisitas(
  visitas: readonly Visita[],
  filtros: FiltrosCategoria,
  diaInicio: string | null,
): Visita[] {
  return visitas.filter((visita) => {
    const dia = diaDaVisita(visita);
    if (diaInicio !== null && (dia === null || dia < diaInicio)) {
      return false;
    }
    return correspondeTerminal(visita.terminal, filtros) && correspondeCargas(visita.cargas, filtros);
  });
}

export interface OpcoesFiltro {
  terminais: string[];
  cargas: string[];
  sentidos: string[];
}

function ordenar(valores: Set<string>): string[] {
  return [...valores].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function opcoesDeFiltro(
  itens: readonly { terminal: string | null; cargas: readonly Carga[] }[],
): OpcoesFiltro {
  const terminais = new Set<string>();
  const cargas = new Set<string>();
  const sentidos = new Set<string>();
  for (const item of itens) {
    if (item.terminal !== null) {
      terminais.add(item.terminal);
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
  return { terminais: ordenar(terminais), cargas: ordenar(cargas), sentidos: ordenar(sentidos) };
}
