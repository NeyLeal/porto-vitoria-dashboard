import type { Etapa, MotivoFalha, StatusFonte } from "./coleta/tipos.ts";

const FONTE = "sce";

export interface FalhaRegistrada {
  motivo: MotivoFalha;
  etapa: Etapa;
  status: number;
}

export function registrarCiclo(status: StatusFonte, milissegundos: number): void {
  console.log(JSON.stringify({ fonte: FONTE, status, ms: milissegundos }));
}

export function registrarFalha(falha: FalhaRegistrada): void {
  const status = Number.isInteger(falha.status) && falha.status > 0 ? falha.status : undefined;
  console.log(JSON.stringify({ fonte: FONTE, motivo: falha.motivo, status, etapa: falha.etapa }));
}
