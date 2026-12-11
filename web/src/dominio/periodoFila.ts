export type PeriodoFilaId = '7' | '15' | '30' | '60' | 'todo';

export interface OpcaoPeriodoFila {
  id: PeriodoFilaId;
  rotulo: string;
}

export const PERIODOS_FILA: readonly OpcaoPeriodoFila[] = [
  { id: '7', rotulo: 'Próximos 7 dias' },
  { id: '15', rotulo: 'Próximos 15 dias' },
  { id: '30', rotulo: 'Próximos 30 dias' },
  { id: '60', rotulo: 'Próximos 60 dias' },
  { id: 'todo', rotulo: 'Tudo o que houver' },
];

export const PERIODO_FILA_PADRAO: PeriodoFilaId = 'todo';

export function periodoFilaValido(valor: unknown): PeriodoFilaId {
  const encontrado = PERIODOS_FILA.find((periodo) => periodo.id === valor);
  return encontrado === undefined ? PERIODO_FILA_PADRAO : encontrado.id;
}

export function diasDoPeriodoFila(periodo: PeriodoFilaId): number | null {
  return periodo === 'todo' ? null : Number(periodo);
}

export interface TextosPeriodoFila {
  titulo: string;
  legenda: string;
  vazia: string;
}

export function textosDoPeriodoFila(periodo: PeriodoFilaId): TextosPeriodoFila {
  const dias = diasDoPeriodoFila(periodo);
  if (dias === null) {
    return {
      titulo: 'Todas as chegadas previstas',
      legenda: 'Todos os navios esperados',
      vazia: 'Nenhuma chegada prevista.',
    };
  }
  return {
    titulo: `Chegadas previstas nos próximos ${String(dias)} dias`,
    legenda: `Navios esperados nos próximos ${String(dias)} dias`,
    vazia: `Nenhuma chegada prevista para os próximos ${String(dias)} dias.`,
  };
}
