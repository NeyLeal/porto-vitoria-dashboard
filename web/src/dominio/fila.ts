import type { Navio } from '../dados/tipos';

const HORA_MS = 60 * 60 * 1000;
const SETE_DIAS_MS = 7 * 24 * HORA_MS;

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

export function chegadasProximos7Dias(navios: readonly Navio[], agoraMs: number): Navio[] {
  return navios
    .filter((navio) => {
      if (navio.situacao !== 'esperado' || navio.eta === null) {
        return false;
      }
      const eta = Date.parse(navio.eta);
      return eta >= agoraMs && eta <= agoraMs + SETE_DIAS_MS;
    })
    .sort((a, b) => Date.parse(a.eta ?? '') - Date.parse(b.eta ?? ''));
}
