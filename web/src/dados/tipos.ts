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

export type TipoConferencia = 'volume' | 'conteiner' | 'veiculo';

export interface QuantidadeConferencia {
  unidades: number | null;
  kg: number | null;
}

export interface PoraoConferencia {
  porao: string | null;
  porto_destino: string | null;
  carga: string | null;
  planejado_kg: number | null;
  conferido_kg: number | null;
  saldo_kg: number | null;
}

export interface ProducaoConferencia {
  data: string | null;
  periodo: string | null;
  porao: string | null;
  unidades: number | null;
  kg: number | null;
}

export interface Conferencia {
  viagem: string | null;
  tipo: TipoConferencia;
  encerrada: boolean;
  lido_em: string | null;
  ultima_requisicao: string | null;
  previsto: QuantidadeConferencia;
  realizado: QuantidadeConferencia;
  saldo: QuantidadeConferencia;
  progresso_pct: number | null;
  poroes: PoraoConferencia[];
  producao: ProducaoConferencia[];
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
  conferencias: Conferencia[];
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

export type StatusFonte = 'ok' | 'falhou' | 'layout_mudou' | 'sem_credencial';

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

export type ResultadoAcesso = 'entrou' | 'falhou' | 'bloqueado' | 'saiu';

export interface Acesso {
  em: string | null;
  usuario: string | null;
  resultado: ResultadoAcesso | null;
  ip: string | null;
  navegador: string | null;
}

export interface Sessao {
  usuario: string;
  admin: boolean;
  expira_em: string;
}
