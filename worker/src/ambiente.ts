import type { Armazenamento } from "./armazenamento.ts";

export interface Ambiente {
  ASSETS: Fetcher;
  ARMAZENAMENTO: DurableObjectNamespace<Armazenamento>;
  ORIGEM_PERMITIDA: string;
  SESSAO_CHAVE?: string;
  USUARIOS?: string;
}

export interface MetaAcesso {
  ip: string | null;
  navegador: string | null;
}

export type ResultadoAcesso = "entrou" | "falhou" | "bloqueado" | "saiu";

export interface LinhaAcesso {
  em: number;
  usuario: string;
  resultado: ResultadoAcesso;
  ip: string | null;
  navegador: string | null;
}

export type Reserva = { bloqueado: false } | { bloqueado: true; retryAfter: number };
