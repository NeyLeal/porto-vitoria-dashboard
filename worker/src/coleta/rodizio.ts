export const PRIORIDADE_INICIAL: readonly string[] = ["atracados", "barra", "esperados"];

export interface Escolha {
  indice: number;
  extra: boolean;
}

export function escolherFonte(
  ids: readonly string[],
  ponteiro: number,
  extraUsado: boolean,
  semDados: ReadonlySet<string>,
): Escolha {
  const regular = ponteiro % ids.length;
  if (!extraUsado) {
    const urgente = PRIORIDADE_INICIAL.find((id) => ids.includes(id) && semDados.has(id));
    if (urgente !== undefined && urgente !== ids[regular]) {
      return { indice: ids.indexOf(urgente), extra: true };
    }
  }
  return { indice: regular, extra: false };
}
