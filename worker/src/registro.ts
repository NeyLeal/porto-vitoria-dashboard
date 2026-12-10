import type { MotivoFalha } from "./coleta/tipos.ts";

const MAXIMO_LOCAL = 200;
const NOME_DE_ERRO = /^[A-Za-z]{1,40}$/;
const INVISIVEIS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

export interface FalhaRegistrada {
  motivo: MotivoFalha;
  status: number;
  local: string | null;
  erro: string | null;
}

export function registrarFonte(fonte: string, status: string, milissegundos: number): void {
  console.log(JSON.stringify({ fonte, status, ms: milissegundos }));
}

export function localSeguro(host: string, caminho: string): string {
  return Array.from(`${host}${caminho}`.replace(INVISIVEIS, ""))
    .slice(0, MAXIMO_LOCAL)
    .join("");
}

export function nomeDeErro(erro: unknown): string | null {
  const nome = erro instanceof Error ? erro.name : null;
  return nome !== null && NOME_DE_ERRO.test(nome) ? nome : null;
}

export function registrarFalha(fonte: string, falha: FalhaRegistrada, milissegundos: number): void {
  console.log(
    JSON.stringify({
      fonte,
      motivo: falha.motivo,
      status: Number.isInteger(falha.status) ? falha.status : 0,
      local: falha.local === null ? null : localSeguro(falha.local, ""),
      erro: falha.erro !== null && NOME_DE_ERRO.test(falha.erro) ? falha.erro : null,
      ms: milissegundos,
    }),
  );
}
