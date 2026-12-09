import type { Carga, Navio, Visita } from '../dados/tipos';
import { diaDoInstante, type PeriodoId } from './periodo';
import { normalizarTexto } from './texto';

export interface FiltrosCategoria {
  terminal: string | null;
  carga: string | null;
  sentido: string | null;
  empresa: string | null;
}

export interface Filtros extends FiltrosCategoria {
  periodo: PeriodoId;
}

export interface ComEmpresas {
  agencia: string | null;
  operador: string | null;
}

export const FILTROS_INICIAIS: Filtros = { periodo: '30', terminal: null, carga: null, sentido: null, empresa: null };

export function temFiltroDeCategoria(filtros: FiltrosCategoria): boolean {
  return filtros.terminal !== null || filtros.carga !== null || filtros.sentido !== null || filtros.empresa !== null;
}

export function cargasCorrespondentes(cargas: readonly Carga[], filtros: Pick<FiltrosCategoria, 'carga' | 'sentido'>): Carga[] {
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

export function filtrarPorEmpresa<T extends ComEmpresas>(itens: readonly T[], busca: string | null): T[] {
  const alvo = buscaNormalizada(busca);
  return itens.filter((item) => correspondeEmpresa(item, alvo));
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

export function diaDaVisita(visita: Visita): string | null {
  return diaDoInstante(visita.atracou ?? visita.visto_primeiro_em);
}

export function filtrarVisitas(
  visitas: readonly Visita[],
  filtros: FiltrosCategoria,
  diaInicio: string | null,
): Visita[] {
  const alvo = buscaNormalizada(filtros.empresa);
  return visitas.filter((visita) => {
    const dia = diaDaVisita(visita);
    if (diaInicio !== null && (dia === null || dia < diaInicio)) {
      return false;
    }
    return (
      correspondeTerminal(visita.terminal, filtros) &&
      correspondeCargas(visita.cargas, filtros) &&
      correspondeEmpresa(visita, alvo)
    );
  });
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
