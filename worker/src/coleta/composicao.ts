export const VERSAO_AGORA = 2;

export function comporAgora(corpo: string, coletadoEm: string, verificadoEm: string): string {
  return `{"versao":${String(VERSAO_AGORA)},"coletado_em":${JSON.stringify(coletadoEm)},"verificado_em":${JSON.stringify(verificadoEm)},${corpo.slice(1)}`;
}