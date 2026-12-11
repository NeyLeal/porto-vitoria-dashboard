export type TipoOperacao = 'volume' | 'conteiner' | 'veiculo';
export type SituacaoOperacao = 'em_operacao' | 'aguardando' | 'encerrada';
export type StatusFonte = 'ok' | 'falhou' | 'layout_mudou' | 'sem_credencial';

export type MotivoColeta =
  | 'sem_credencial'
  | 'credencial_invalida'
  | 'login_recusado'
  | 'login_em_espera'
  | 'sem_sessao'
  | 'http_status'
  | 'redirecionamento_recusado'
  | 'tempo_esgotado'
  | 'grande_demais'
  | 'vazio'
  | 'rede'
  | 'layout_mudou'
  | 'limite_requisicoes'
  | 'erro_interno';

export type ResultadoExecucao = 'ok' | 'sem_mudanca' | 'falhou' | 'layout_mudou' | 'sem_credencial' | 'ignorada';

export type EtapaColeta =
  | 'credencial'
  | 'login_formulario'
  | 'login_envio'
  | 'painel'
  | 'painel_encerrado'
  | 'viagem'
  | 'planejamento'
  | 'ternos'
  | 'armazenamento'
  | 'ciclo';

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
  motivo: MotivoColeta | null;
  falhas_seguidas: number | null;
  intervalo_coleta_s: number | null;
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

export interface Execucao {
  id: string;
  inicio: string;
  ms: number;
  resultado: ResultadoExecucao;
  motivo: MotivoColeta | null;
  etapa: EtapaColeta | null;
  status_http: number | null;
  requisicoes: number;
  login: boolean;
  painel_mudou: boolean;
  cartoes: number | null;
  viagens_lidas: number;
  mudancas: number;
}

export interface MotivoContado {
  motivo: MotivoColeta;
  total: number;
}

export interface Saude {
  agora: string;
  intervalo_coleta_s: number;
  ultima_execucao: string | null;
  ultima_leitura_boa: string | null;
  falhas_seguidas: number;
  login_bloqueado_ate: string | null;
  sessao_sce: boolean;
  contagem_24h: Record<ResultadoExecucao, number>;
  motivos_24h: MotivoContado[];
  execucoes: Execucao[];
  execucoes_ocultas: number;
}
