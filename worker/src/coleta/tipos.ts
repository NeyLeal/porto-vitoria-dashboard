export class LayoutMudou extends Error {}

export class FonteIndisponivel extends Error {}

export type MotivoFalha =
  | "http_status"
  | "redirecionamento_recusado"
  | "laco_redirecionamento"
  | "tempo_esgotado"
  | "grande_demais"
  | "vazio"
  | "rede"
  | "layout_mudou"
  | "cpu";

export class FalhaFonte extends FonteIndisponivel {
  motivo: MotivoFalha;
  status: number;
  local: string | null;
  erro: string | null;

  constructor(motivo: MotivoFalha, status = 0, local: string | null = null, erro: string | null = null) {
    super(motivo);
    this.motivo = motivo;
    this.status = status;
    this.local = local;
    this.erro = erro;
  }
}

export type StatusFonte = "ok" | "falhou" | "layout_mudou";

export type FonteId =
  | "atracados"
  | "barra"
  | "esperados"
  | "lineup"
  | "bercos_agora"
  | "bercos_agenda";

export interface Carga {
  operacao: string;
  mercadoria: string | null;
  quantidade: number | null;
  unidade: string | null;
  embalagem: string | null;
}

export interface NavioPcn {
  duv: string | null;
  identificador: string | null;
  berco: string | null;
  navio: string | null;
  bandeira: string | null;
  comprimentoM: number | null;
  caladoChegada: string | null;
  caladoSaida: string | null;
  agencia: string | null;
  cais: string | null;
  operador: string | null;
  data1: string | null;
  data2: string | null;
  terminal: string;
  cargas: Carga[];
}

export interface PaginaPcn {
  atualizadaEm: string | null;
  navios: NavioPcn[];
}

export interface CargaLineup {
  operador: string | null;
  mercadoria: string | null;
  quantidade: number | null;
  progressoPct: number | null;
}

export interface NavioLineup {
  secao: string;
  programacao: string | null;
  berco: string | null;
  navio: string | null;
  situacaoProgramacao: string | null;
  fundeio: string | null;
  atracacao: string | null;
  desatracacao: string | null;
  agencia: string | null;
  cargas: CargaLineup[];
}

export interface Berco {
  codigo: string;
  nome: string;
  porto: string | null;
  terminal: string;
  status: string;
  navio: string | null;
  atracacao: string | null;
  carga_sentido: string | null;
  inicio: string | null;
  fim: string | null;
  motivo: string | null;
  observacao: string | null;
  x: number | null;
  y: number | null;
}

export interface EventoAgenda {
  berco: string;
  inicio: string;
  fim: string | null;
  tipo: string;
  descricao: string | null;
}

export interface DadosFontes {
  atracados?: PaginaPcn;
  barra?: PaginaPcn;
  esperados?: PaginaPcn;
  lineup?: NavioLineup[];
  bercos_agora?: Berco[];
  bercos_agenda?: EventoAgenda[];
}

export type DadoDeFonte = PaginaPcn | NavioLineup[] | Berco[] | EventoAgenda[];

export type StatusPorFonte = Record<FonteId, StatusFonte>;
