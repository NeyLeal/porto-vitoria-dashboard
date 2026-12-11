import { formatarData } from "../http.ts";

export const VERSAO_AGORA = 3;

export function comporAgora(corpo: string, lidoEm: number, verificadoEm: number, fonte: string): string {
  return `{"versao":${String(VERSAO_AGORA)},"lido_em":${JSON.stringify(formatarData(lidoEm))},"verificado_em":${JSON.stringify(formatarData(verificadoEm))},"fonte":${JSON.stringify(fonte)},${corpo}`;
}
