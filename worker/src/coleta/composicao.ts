import { formatarData } from "../http.ts";

export const VERSAO_AGORA = 3;

export interface ExtrasDoAgora {
  motivo: string | null;
  falhasSeguidas: number;
  intervaloColetaS: number;
}

export function comporAgora(
  corpo: string,
  lidoEm: number,
  verificadoEm: number,
  fonte: string,
  extras: ExtrasDoAgora,
): string {
  return `{"versao":${String(VERSAO_AGORA)},"lido_em":${JSON.stringify(formatarData(lidoEm))},"verificado_em":${JSON.stringify(formatarData(verificadoEm))},"fonte":${JSON.stringify(fonte)},"motivo":${JSON.stringify(extras.motivo)},"falhas_seguidas":${String(extras.falhasSeguidas)},"intervalo_coleta_s":${String(extras.intervaloColetaS)},${corpo}`;
}
