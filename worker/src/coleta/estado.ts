import type { CartaoPainel, Etapa, MotivoFalha, ResultadoExecucao, StatusFonte, TipoOperacao } from "./tipos.ts";

export const RETENCAO_ENCERRADAS_MS = 48 * 3600 * 1000;
export const RELEITURA_DETALHE_MS = 10 * 60 * 1000;
export const BLOQUEIO_LOGIN_MS = 30 * 60 * 1000;
export const LIMITE_CORPO_CARACTERES = 1500000;
export const DURACAO_TRAVA_MS = 55000;
export const BLOQUEIO_RESPOSTA_ILEGIVEL_MS = 10 * 60 * 1000;
export const INTERVALO_LOGIN_MS = 10 * 60 * 1000;
export const RETENCAO_EXECUCOES_MS = 7 * 24 * 3600 * 1000;
export const INTERVALO_COLETA_S = 60;
export const MAXIMO_EXECUCOES_NA_SAUDE = 200;
export const JANELA_SAUDE_MS = 24 * 3600 * 1000;

export type EstadoViagem = "aberta" | "saiu" | "encerrada";

export interface InicioDoCiclo {
  ignorada: false;
  cookie: string | null;
  loginBloqueadoAte: number;
  loginEnviadoEm: number;
  hashPainel: string | null;
  resultadoPainel: string | null;
  falhasSeguidas: number;
  cartoes: number | null;
}

export interface CicloIgnorado {
  ignorada: true;
}

export type ResultadoDoFechamento = "fechado" | "corpo_grande" | "sem_trava";

export interface LinhaDeExecucao {
  execucao: string;
  inicio: number;
  ms: number;
  resultado: ResultadoExecucao;
  motivo: MotivoFalha | null;
  etapa: Etapa | null;
  statusHttp: number | null;
  requisicoes: number;
  login: boolean;
  painelMudou: boolean;
  cartoes: number | null;
  viagensDetalhe: readonly string[];
  mudancas: number;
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
  iniciarCiclo(agora: number, dono: string): Promise<InicioDoCiclo | CicloIgnorado> | InicioDoCiclo | CicloIgnorado;
  salvarSessao(dono: string, cookie: string | null): Promise<boolean> | boolean;
  bloquearLogin(dono: string, ate: number): Promise<boolean> | boolean;
  registrarEnvioDeLogin(dono: string, agora: number): Promise<boolean> | boolean;
  aplicarPainel(dono: string, cartoes: CartaoPainel[], hash: string): Promise<number | null> | number | null;
  marcarPainel(dono: string, resultado: "layout_mudou", hash: string): Promise<boolean> | boolean;
  viagensSaidas(): Promise<string[]> | string[];
  aplicarEncerradas(dono: string, agora: number, cartoes: CartaoPainel[]): Promise<boolean> | boolean;
  proximoDetalhe(
    dono: string,
    agora: number,
    aceitaVolume: boolean,
    excluidas: readonly string[],
  ): Promise<ViagemParaDetalhe | null> | ViagemParaDetalhe | null;
  gravarDetalhe(
    dono: string,
    agora: number,
    viagem: string,
    poroes: string,
    producao: string,
    carga: string | null,
  ): Promise<boolean> | boolean;
  fecharCiclo(
    dono: string,
    agora: number,
    fonte: StatusFonte,
    painelOk: boolean,
    motivo: MotivoFalha | null,
    cartoes: number | null,
  ): Promise<ResultadoDoFechamento> | ResultadoDoFechamento;
  registrarExecucao(linha: LinhaDeExecucao): Promise<void> | void;
  liberarTrava(dono: string): Promise<void> | void;
}
