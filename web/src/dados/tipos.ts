export type Situacao = 'atracado' | 'na_barra' | 'esperado';
export type StatusBerco = 'disponivel' | 'atracado' | 'manutencao' | 'indisponivel';
export type TipoAgenda = 'atracacao' | 'manutencao' | 'indisponivel';

export interface Carga {
  operacao: string | null;
  mercadoria: string | null;
  quantidade: number | null;
  unidade: string | null;
  embalagem: string | null;
}

export type UnidadeMovimentacao = 't' | 'un';

export interface CargaMovimentada {
  mercadoria: string;
  operador: string | null;
  total: number;
  movimentado: number;
  restante: number;
  progresso_pct: number | null;
}

export interface Movimentacao {
  unidade: UnidadeMovimentacao | null;
  total: number;
  movimentado: number;
  restante: number;
  progresso_pct: number | null;
  cargas: CargaMovimentada[];
}

export interface Navio {
  duv: string | null;
  situacao: Situacao;
  atracacao: string | null;
  navio: string | null;
  bandeira: string | null;
  comprimento_m: number | null;
  agencia: string | null;
  operador: string | null;
  cais: string | null;
  berco: string | null;
  terminal: string | null;
  eta: string | null;
  chegada_barra: string | null;
  atracou_em: string | null;
  saida_prevista: string | null;
  progresso_pct: number | null;
  movimentacao?: Movimentacao | null;
  cargas: Carga[];
}

export interface Berco {
  codigo: string;
  nome: string | null;
  terminal: string | null;
  status: StatusBerco;
  navio: string | null;
  inicio: string | null;
  fim: string | null;
  motivo: string | null;
  observacao: string | null;
}

export interface EventoAgenda {
  berco: string;
  inicio: string;
  fim: string;
  tipo: TipoAgenda;
  descricao: string | null;
}

export interface Resumo {
  atracados: number;
  na_barra: number;
  esperados: number;
  bercos_disponiveis: number;
  bercos_manutencao: number;
  bercos_indisponiveis: number;
}

export type StatusFonte = 'ok' | 'falhou' | 'layout_mudou';

export interface DadosAgora {
  verificado_em: string | null;
  coletado_em: string | null;
  fonte_atualizada_em: string | null;
  resumo: Resumo;
  navios: Navio[];
  bercos: Berco[];
  agenda_bercos: EventoAgenda[];
  fontes: ReadonlyMap<string, StatusFonte>;
}

export interface Visita {
  duv: string | null;
  navio: string | null;
  agencia: string | null;
  operador: string | null;
  terminal: string | null;
  berco: string | null;
  cargas: Carga[];
  visto_primeiro_em: string | null;
  chegou_barra: string | null;
  atracou: string | null;
  desatracou: string | null;
  espera_barra_h: number | null;
  tempo_atracado_h: number | null;
}

export interface HoraBercos {
  hora: string;
  bercos: ReadonlyMap<string, StatusBerco>;
}

export interface DiaIndicadores {
  dia: string;
  espera_media_barra_h: number | null;
  ocupacao_bercos_pct: number | null;
  atracacoes: number | null;
  desatracacoes: number | null;
  na_barra_max: number | null;
  toneladas_por_mercadoria: ReadonlyMap<string, number>;
  toneladas_por_terminal: ReadonlyMap<string, number>;
  por_sentido: ReadonlyMap<string, number>;
}

export interface FonteColeta {
  status: string | null;
  ultimo_ok: string | null;
  falhas_seguidas: number | null;
}

export interface DadosColeta {
  ultima_coleta: string | null;
  ultima_com_mudanca: string | null;
  fontes: ReadonlyMap<string, FonteColeta>;
}

export interface IndiceDados {
  visitas: string[];
  bercos: string[];
  diario: number[];
}
