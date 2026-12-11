export type TipoOperacao = 'volume' | 'conteiner' | 'veiculo';
export type SituacaoOperacao = 'em_operacao' | 'aguardando' | 'encerrada';
export type StatusFonte = 'ok' | 'falhou' | 'layout_mudou' | 'sem_credencial';

export interface Quantidade {
  unidades: number;
  kg: number;
}

export interface Porao {
  porao: string | null;
  porto_destino: string | null;
  carga: string | null;
  planejado_kg: number;
  conferido_kg: number;
  saldo_kg: number;
}

export interface Producao {
  data: string;
  periodo: string;
  porao: string | null;
  unidades: number | null;
  kg: number | null;
}

export interface Operacao {
  viagem: string;
  navio: string;
  nome_sce: string | null;
  tipo: TipoOperacao;
  produto: string | null;
  operador: string | null;
  berco: string | null;
  terminal: string | null;
  inicio: string | null;
  situacao: SituacaoOperacao;
  encerrada: boolean;
  detalhe_lido_em: string | null;
  ultima_requisicao: string | null;
  previsto: Quantidade;
  realizado: Quantidade;
  saldo: Quantidade;
  progresso_pct: number;
  poroes: Porao[];
  producao: Producao[];
}

export interface ResumoOperacoes {
  em_operacao: number;
  aguardando: number;
  encerradas: number;
}

export interface DadosAgora {
  lido_em: string;
  verificado_em: string | null;
  fonte: StatusFonte;
  resumo: ResumoOperacoes;
  operacoes: Operacao[];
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
