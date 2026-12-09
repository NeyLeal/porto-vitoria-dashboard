import type { Navio } from '../dados/tipos';
import { diaSaoPaulo } from './periodo';
import { diasDoPeriodoFila, type PeriodoFilaId } from './periodoFila';

const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;

export interface NavioNaFila {
  navio: Navio;
  horasEspera: number | null;
}

export function horasDeEspera(chegadaBarra: string | null, agoraMs: number): number | null {
  if (chegadaBarra === null) {
    return null;
  }
  const chegada = Date.parse(chegadaBarra);
  if (Number.isNaN(chegada) || chegada > agoraMs) {
    return null;
  }
  return Math.round(((agoraMs - chegada) / HORA_MS) * 10) / 10;
}

export function naBarraComEspera(navios: readonly Navio[], agoraMs: number): NavioNaFila[] {
  return navios
    .filter((navio) => navio.situacao === 'na_barra')
    .map((navio) => ({ navio, horasEspera: horasDeEspera(navio.chegada_barra, agoraMs) }))
    .sort((a, b) => (b.horasEspera ?? -1) - (a.horasEspera ?? -1));
}

function etaFutura(navio: Navio, agoraMs: number): number | null {
  if (navio.situacao !== 'esperado' || navio.eta === null) {
    return null;
  }
  const eta = Date.parse(navio.eta);
  return Number.isNaN(eta) || eta < agoraMs ? null : eta;
}

export function chegadasNoPeriodo(navios: readonly Navio[], agoraMs: number, periodo: PeriodoFilaId): Navio[] {
  const dias = diasDoPeriodoFila(periodo);
  const limite = dias === null ? Infinity : agoraMs + dias * DIA_MS;
  return navios
    .filter((navio) => {
      const eta = etaFutura(navio, agoraMs);
      return eta !== null && eta <= limite;
    })
    .sort((a, b) => Date.parse(a.eta ?? '') - Date.parse(b.eta ?? ''));
}

export interface HorizontePrevisoes {
  dia: string;
  dias: number;
  etaMs: number;
}

function formatarDiaMes(dia: string): string {
  const [, mes, diaDoMes] = dia.split('-');
  return `${diaDoMes ?? ''}/${mes ?? ''}`;
}

export function horizonteDasPrevisoes(navios: readonly Navio[], agoraMs: number): HorizontePrevisoes | null {
  let maior: number | null = null;
  for (const navio of navios) {
    const eta = etaFutura(navio, agoraMs);
    if (eta !== null && (maior === null || eta > maior)) {
      maior = eta;
    }
  }
  if (maior === null) {
    return null;
  }
  return { dia: formatarDiaMes(diaSaoPaulo(maior)), dias: Math.floor((maior - agoraMs) / DIA_MS), etaMs: maior };
}

export function periodoAlemDoHorizonte(periodo: PeriodoFilaId, horizonte: HorizontePrevisoes, agoraMs: number): boolean {
  const dias = diasDoPeriodoFila(periodo);
  return dias !== null && agoraMs + dias * DIA_MS > horizonte.etaMs;
}
