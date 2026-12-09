import { MAX_ARQUIVOS_ANUAIS, MAX_ARQUIVOS_MENSAIS } from '../dados/limites';

export type PeriodoId = '7' | '30' | '90' | 'todo';

export const PERIODOS: readonly { id: PeriodoId; rotulo: string }[] = [
  { id: '7', rotulo: 'Últimos 7 dias' },
  { id: '30', rotulo: 'Últimos 30 dias' },
  { id: '90', rotulo: 'Últimos 90 dias' },
  { id: 'todo', rotulo: 'Todo o histórico' },
];

const DESLOCAMENTO_SAO_PAULO_MS = 3 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

export function diaSaoPaulo(instanteMs: number): string {
  return new Date(instanteMs - DESLOCAMENTO_SAO_PAULO_MS).toISOString().slice(0, 10);
}

export function diaInicioDoPeriodo(periodo: PeriodoId, agoraMs: number): string | null {
  if (periodo === 'todo') {
    return null;
  }
  return diaSaoPaulo(agoraMs - Number(periodo) * DIA_MS);
}

export function mesesDoPeriodo(meses: readonly string[], diaInicio: string | null): string[] {
  const ordenados = [...new Set(meses)].sort().reverse();
  const dentro = diaInicio === null ? ordenados : ordenados.filter((mes) => mes >= diaInicio.slice(0, 7));
  return dentro.slice(0, MAX_ARQUIVOS_MENSAIS);
}

export function anosDoPeriodo(anos: readonly number[], diaInicio: string | null): number[] {
  const ordenados = [...new Set(anos)].sort((a, b) => b - a);
  const dentro = diaInicio === null ? ordenados : ordenados.filter((ano) => ano >= Number(diaInicio.slice(0, 4)));
  return dentro.slice(0, MAX_ARQUIVOS_ANUAIS);
}

export function diaDoInstante(iso: string | null): string | null {
  return iso === null ? null : iso.slice(0, 10);
}
