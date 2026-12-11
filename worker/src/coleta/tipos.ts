export const MOTIVOS = [
  "sem_credencial",
  "credencial_invalida",
  "login_recusado",
  "login_em_espera",
  "sem_sessao",
  "http_status",
  "redirecionamento_recusado",
  "tempo_esgotado",
  "grande_demais",
  "vazio",
  "rede",
  "layout_mudou",
  "limite_requisicoes",
  "erro_interno",
] as const;

export type MotivoFalha = (typeof MOTIVOS)[number];

export const ETAPAS = [
  "credencial",
  "login_formulario",
  "login_envio",
  "painel",
  "painel_encerrado",
  "viagem",
  "planejamento",
  "ternos",
  "armazenamento",
  "ciclo",
] as const;

export type Etapa = (typeof ETAPAS)[number];

export const RESULTADOS = ["ok", "sem_mudanca", "falhou", "layout_mudou", "sem_credencial", "ignorada"] as const;

export type ResultadoExecucao = (typeof RESULTADOS)[number];

export type CampoDoFormulario = "csrf_token" | "script_case_init" | "resposta_login";

interface DetalhesDaFalha {
  classe?: string;
  campo?: CampoDoFormulario;
}

export class FalhaSce extends Error {
  motivo: MotivoFalha;
  etapa: Etapa;
  status: number;
  classe: string;
  campo: CampoDoFormulario | null;

  constructor(motivo: MotivoFalha, etapa: Etapa, status = 0, detalhes: DetalhesDaFalha = {}) {
    super(motivo);
    this.motivo = motivo;
    this.etapa = etapa;
    this.status = status;
    this.classe = detalhes.classe ?? "Error";
    this.campo = detalhes.campo ?? null;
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
