import { PERIODO_FILA_PADRAO, periodoFilaValido, type PeriodoFilaId } from '../dominio/periodoFila';

const CHAVE_PERIODO_FILA = 'painel.fila.periodo';

export function lerPeriodoFila(): PeriodoFilaId {
  try {
    return periodoFilaValido(window.localStorage.getItem(CHAVE_PERIODO_FILA));
  } catch {
    return PERIODO_FILA_PADRAO;
  }
}

export function gravarPeriodoFila(periodo: PeriodoFilaId): void {
  try {
    window.localStorage.setItem(CHAVE_PERIODO_FILA, periodo);
  } catch {
    return;
  }
}
