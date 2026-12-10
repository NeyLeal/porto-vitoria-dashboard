const DESLOCAMENTO_SAO_PAULO_MS = 3 * 60 * 60 * 1000;

export function diaSaoPaulo(instanteMs: number): string {
  return new Date(instanteMs - DESLOCAMENTO_SAO_PAULO_MS).toISOString().slice(0, 10);
}
