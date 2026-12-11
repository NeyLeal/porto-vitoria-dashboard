import type { CartaoPainel, StatusFonte, TipoOperacao } from "./tipos.ts";

export const RETENCAO_ENCERRADAS_MS = 48 * 3600 * 1000;
export const RELEITURA_DETALHE_MS = 30 * 60 * 1000;
export const BLOQUEIO_LOGIN_MS = 30 * 60 * 1000;
export const LIMITE_CORPO_CARACTERES = 1500000;

export type EstadoViagem = "aberta" | "saiu" | "encerrada";

export interface InicioDoCiclo {
  cookie: string | null;
  loginBloqueadoAte: number;
  hashPainel: string | null;
  resultadoPainel: string | null;
}

export interface ViagemParaDetalhe {
  viagem: string;
  tipo: TipoOperacao;
}

export type LinhaViagem = {
  viagem: string;
  nome_sce: string;
  navio: string;
  tipo: TipoOperacao;
  operador: string | null;
  berco: string | null;
  terminal: string | null;
  inicio: string | null;
  ultima_requisicao: string | null;
  etiqueta: string | null;
  carga_porao: string | null;
  prev_un: number | null;
  prev_kg: number | null;
  real_un: number | null;
  real_kg: number | null;
  saldo_un: number | null;
  saldo_kg: number | null;
  estado: EstadoViagem;
  detalhe_lido_em: number | null;
  poroes: string;
  producao: string;
};

export interface DestinoDaColeta {
  iniciarCiclo(agora: number): Promise<InicioDoCiclo> | InicioDoCiclo;
  salvarSessao(cookie: string | null): Promise<void> | void;
  bloquearLogin(ate: number): Promise<void> | void;
  aplicarPainel(cartoes: CartaoPainel[], hash: string): Promise<void> | void;
  marcarPainel(resultado: "layout_mudou", hash: string): Promise<void> | void;
  viagensSaidas(): Promise<string[]> | string[];
  aplicarEncerradas(agora: number, cartoes: CartaoPainel[]): Promise<void> | void;
  proximoDetalhe(agora: number, aceitaVolume: boolean): Promise<ViagemParaDetalhe | null> | ViagemParaDetalhe | null;
  gravarDetalhe(
    agora: number,
    viagem: string,
    poroes: string,
    producao: string,
    carga: string | null,
  ): Promise<void> | void;
  fecharCiclo(agora: number, fonte: StatusFonte, painelOk: boolean): Promise<boolean> | boolean;
}
