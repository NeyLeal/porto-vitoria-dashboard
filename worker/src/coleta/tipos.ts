export type MotivoFalha =
  | "sem_credencial"
  | "credencial_invalida"
  | "login_recusado"
  | "login_em_espera"
  | "sem_sessao"
  | "http_status"
  | "redirecionamento_recusado"
  | "tempo_esgotado"
  | "grande_demais"
  | "vazio"
  | "rede"
  | "layout_mudou"
  | "limite_requisicoes"
  | "erro_interno";

export type Etapa =
  | "credencial"
  | "login_formulario"
  | "login_envio"
  | "painel"
  | "painel_encerrado"
  | "viagem"
  | "planejamento"
  | "ternos"
  | "armazenamento"
  | "ciclo";

export class FalhaSce extends Error {
  motivo: MotivoFalha;
  etapa: Etapa;
  status: number;

  constructor(motivo: MotivoFalha, etapa: Etapa, status = 0) {
    super(motivo);
    this.motivo = motivo;
    this.etapa = etapa;
    this.status = status;
  }
}

export type StatusFonte = "ok" | "falhou" | "layout_mudou" | "sem_credencial";

export type TipoOperacao = "volume" | "conteiner" | "veiculo";

export interface Quantidade {
  unidades: number | null;
  kg: number | null;
}

export interface CartaoPainel {
  viagem: string;
  nomeSce: string;
  navio: string;
  tipo: TipoOperacao;
  operador: string | null;
  berco: string | null;
  terminal: string | null;
  inicio: string | null;
  ultimaRequisicao: string | null;
  etiqueta: string | null;
  previsto: Quantidade;
  realizado: Quantidade;
  saldo: Quantidade;
}

export interface Porao {
  porao: string;
  portoDestino: string | null;
  carga: string | null;
  planejadoKg: number | null;
  conferidoKg: number | null;
  saldoKg: number | null;
}

export interface LinhaProducao {
  data: string;
  periodo: string;
  porao: string;
  unidades: number | null;
  kg: number | null;
}
