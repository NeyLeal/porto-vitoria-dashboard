import type { CargaFila, DadosFila, FonteFila, NavioFila, SentidoCarga } from '../dados/tipos';
import { formatarDiaMes, formatarNumero, SEM_VALOR } from './formato';
import { diasDoPeriodoFila, type PeriodoFilaId } from './periodoFila';

const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;
const ZONA = 'America/Sao_Paulo';

export interface FiltrosFila {
  operador: string | null;
  terminal: string | null;
}

export const FILTROS_FILA_INICIAIS: FiltrosFila = { operador: null, terminal: null };

export interface NavioNaFila {
  navio: NavioFila;
  horasEspera: number | null;
}

export interface HorizontePrevisoes {
  dia: string;
  dias: number;
  etaMs: number;
}

const formatadorDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const ROTULO_FONTE_FILA: Record<FonteFila, string> = {
  barra: 'barra',
  esperados: 'esperados',
  lineup: 'line-up',
};

export const ROTULO_SENTIDO: Record<SentidoCarga, string> = {
  embarque: 'Embarque',
  desembarque: 'Desembarque',
};

export function filtrarNaviosFila(navios: readonly NavioFila[], filtros: FiltrosFila): NavioFila[] {
  return navios.filter(
    (navio) =>
      (filtros.operador === null || navio.operador === filtros.operador) &&
      (filtros.terminal === null || navio.terminal === filtros.terminal),
  );
}

function listarOrdenados(valores: readonly (string | null)[]): string[] {
  const unicos = new Set<string>();
  for (const valor of valores) {
    if (valor !== null && valor !== '') {
      unicos.add(valor);
    }
  }
  return [...unicos].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function listarOperadoresFila(navios: readonly NavioFila[]): string[] {
  return listarOrdenados(navios.map((navio) => navio.operador));
}

export function listarTerminaisFila(navios: readonly NavioFila[]): string[] {
  return listarOrdenados(navios.map((navio) => navio.terminal));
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

export function naBarraComEspera(navios: readonly NavioFila[], agoraMs: number): NavioNaFila[] {
  return navios
    .filter((navio) => navio.situacao === 'na_barra')
    .map((navio) => ({ navio, horasEspera: horasDeEspera(navio.chegada_barra, agoraMs) }))
    .sort((a, b) => (b.horasEspera ?? -1) - (a.horasEspera ?? -1));
}

function etaFutura(navio: NavioFila, agoraMs: number): number | null {
  if (navio.situacao !== 'esperado' || navio.eta === null) {
    return null;
  }
  const eta = Date.parse(navio.eta);
  return Number.isNaN(eta) || eta < agoraMs ? null : eta;
}

export function chegadasNoPeriodo(navios: readonly NavioFila[], agoraMs: number, periodo: PeriodoFilaId): NavioFila[] {
  const dias = diasDoPeriodoFila(periodo);
  const limite = dias === null ? Infinity : agoraMs + dias * DIA_MS;
  return navios
    .filter((navio) => {
      const eta = etaFutura(navio, agoraMs);
      return eta !== null && eta <= limite;
    })
    .sort((a, b) => Date.parse(a.eta ?? '') - Date.parse(b.eta ?? ''));
}

export function horizonteDasPrevisoes(navios: readonly NavioFila[], agoraMs: number): HorizontePrevisoes | null {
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
  return {
    dia: formatarDiaMes(formatadorDia.format(new Date(maior))),
    dias: Math.floor((maior - agoraMs) / DIA_MS),
    etaMs: maior,
  };
}

export function periodoAlemDoHorizonte(periodo: PeriodoFilaId, horizonte: HorizontePrevisoes, agoraMs: number): boolean {
  const dias = diasDoPeriodoFila(periodo);
  return dias !== null && agoraMs + dias * DIA_MS > horizonte.etaMs;
}

export function descreverDias(dias: number): string {
  return `${String(dias)} ${dias === 1 ? 'dia' : 'dias'}`;
}

export function listarSentidos(cargas: readonly CargaFila[]): SentidoCarga[] {
  const sentidos: SentidoCarga[] = [];
  if (cargas.some((carga) => carga.operacao === 'embarque')) {
    sentidos.push('embarque');
  }
  if (cargas.some((carga) => carga.operacao === 'desembarque')) {
    sentidos.push('desembarque');
  }
  return sentidos;
}

export function descreverQuantidadeCarga(carga: CargaFila): string | null {
  if (carga.quantidade === null) {
    return null;
  }
  return [formatarNumero(carga.quantidade), carga.unidade].filter((parte) => parte !== null).join(' ');
}

export function resumirCargas(cargas: readonly CargaFila[]): string {
  if (cargas.length === 0) {
    return SEM_VALOR;
  }
  return cargas
    .map((carga) => {
      const quantidade = descreverQuantidadeCarga(carga);
      return `${carga.mercadoria ?? 'sem mercadoria'}${quantidade === null ? '' : ` (${quantidade})`}`;
    })
    .join('; ');
}

export function fontesComFalha(fontes: DadosFila['fontes']): FonteFila[] {
  return (Object.keys(ROTULO_FONTE_FILA) as FonteFila[]).filter((fonte) => fontes[fonte] === 'falhou');
}

export function textoFontesComFalha(fontes: DadosFila['fontes']): string | null {
  const falhas = fontesComFalha(fontes);
  return falhas.length === 0
    ? null
    : `Parte da fila pode estar desatualizada (Vports: ${falhas.map((fonte) => ROTULO_FONTE_FILA[fonte]).join(', ')}).`;
}

export const AVISO_FILA_DESATUALIZADA = 'A fila não é atualizada há mais de 90 minutos.';
