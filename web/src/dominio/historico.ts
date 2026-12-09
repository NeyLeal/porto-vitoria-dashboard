import type { DiaIndicadores, Visita } from '../dados/tipos';
import { cargasCorrespondentes, type FiltrosCategoria } from './filtros';

export const MAX_LINHAS_VISITAS = 300;

export function somaValores(mapa: ReadonlyMap<string, number>): number | null {
  if (mapa.size === 0) {
    return null;
  }
  let soma = 0;
  for (const valor of mapa.values()) {
    soma += valor;
  }
  return soma;
}

export function resumoPorDia(dias: readonly DiaIndicadores[], diaInicio: string | null): DiaIndicadores[] {
  return dias.filter((dia) => diaInicio === null || dia.dia >= diaInicio).sort((a, b) => b.dia.localeCompare(a.dia));
}

function instanteDaVisita(visita: Visita): number {
  const iso = visita.atracou ?? visita.visto_primeiro_em;
  const ms = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function ordenarVisitas(visitas: readonly Visita[]): Visita[] {
  return [...visitas].sort((a, b) => instanteDaVisita(b) - instanteDaVisita(a));
}

export function mercadoriasDaVisita(visita: Visita, filtros: FiltrosCategoria): string[] {
  const nomes = new Set<string>();
  for (const carga of cargasCorrespondentes(visita.cargas, filtros)) {
    if (carga.mercadoria !== null) {
      nomes.add(carga.mercadoria);
    }
  }
  return [...nomes];
}

export function toneladasDaVisita(visita: Visita, filtros: FiltrosCategoria): number | null {
  let soma: number | null = null;
  for (const carga of cargasCorrespondentes(visita.cargas, filtros)) {
    if (carga.unidade === 't' && carga.quantidade !== null) {
      soma = (soma ?? 0) + carga.quantidade;
    }
  }
  return soma;
}
