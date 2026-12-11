import { ETAPAS, MOTIVOS, RESULTADOS } from "./coleta/tipos.ts";
import type { CampoDoFormulario, Etapa, MotivoFalha, ResultadoExecucao } from "./coleta/tipos.ts";
import type { InfoRequisicao } from "./coleta/rede.ts";
import { FONTES_DA_FILA, MAXIMO_NAVIOS_FILA } from "./fila.ts";

export const EVENTOS_DE_LOG = [
  "ciclo",
  "requisicao",
  "login",
  "falha",
  "aviso",
  "fila_recebida",
  "fila_rejeitada",
] as const;
export type EventoDeLog = (typeof EVENTOS_DE_LOG)[number];

export const CAMPOS_POR_EVENTO: Record<EventoDeLog, readonly string[]> = {
  ciclo: [
    "evento",
    "execucao",
    "nivel",
    "resultado",
    "motivo",
    "etapa",
    "status_http",
    "ms",
    "requisicoes",
    "login",
    "painel_mudou",
    "cartoes",
    "viagens_detalhe",
    "mudancas",
    "falhas_seguidas",
  ],
  requisicao: ["evento", "execucao", "nivel", "etapa", "caminho", "status_http", "ms", "bytes", "saltos", "viagem"],
  login: [
    "evento",
    "execucao",
    "nivel",
    "get_status",
    "post_status",
    "cookie",
    "redir_info",
    "json",
    "tamanho",
    "resultado",
    "erros",
    "chaves",
    "mensagem_sce",
    "menu",
  ],
  falha: ["evento", "execucao", "nivel", "motivo", "etapa", "status_http", "campo", "erro"],
  aviso: ["evento", "execucao", "nivel", "tipo", "ate", "erro"],
  fila_recebida: ["evento", "execucao", "nivel", "navios", "fontes", "ms"],
  fila_rejeitada: ["evento", "execucao", "nivel", "motivo", "ms"],
};

export const TIPOS_DE_AVISO = [
  "trava_ativa",
  "login_em_espera",
  "limite_requisicoes",
  "tempo_parede",
  "fila_sem_token",
  "fila_leitura",
] as const;
export const MOTIVOS_DA_FILA = ["sem_autorizacao", "grande", "json", "formato", "futuro"] as const;
export type MotivoDaFila = (typeof MOTIVOS_DA_FILA)[number];
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

export const MAXIMO_LINHAS_POR_EXECUCAO = 23;
export const MAXIMO_VIAGENS_NO_REGISTRO = 4;
export const MAXIMO_CONTADOR = 100000;
export const MAXIMO_MS = 3600000;

const ID_EXECUCAO = /^[0-9a-f]{8}$/;
const NOME_DE_CLASSE = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
const NUMERO_DE_VIAGEM = /^[0-9]{1,10}$/;
const CAMINHO_PERMITIDO = /^[A-Za-z0-9/_.-]{1,120}$/;
const CAMPOS_PERMITIDOS: readonly CampoDoFormulario[] = ["csrf_token", "script_case_init", "resposta_login"];
const RESULTADO_DO_LOGIN = /^[A-Za-z_]{1,16}$/;
const CHAVE_DO_LOGIN = /^[A-Za-z_]{1,32}$/;
const MAXIMO_ERROS_DO_LOGIN = 1000;
const MAXIMO_CHAVES_DO_LOGIN = 20;
const MAXIMO_MENSAGEM_DO_LOGIN = 120;
const BYTES_DO_ID = 4;

export interface FalhaRegistrada {
  motivo: MotivoFalha;
  etapa: Etapa;
  status: number;
  classe?: string;
  campo?: CampoDoFormulario | null;
}

export interface DiagnosticoLogin {
  getStatus: number | null;
  postStatus: number | null;
  cookie: boolean;
  redirInfo: boolean;
  json: boolean;
  tamanho: number | null;
  resultado: string | null;
  erros: number;
  chaves: readonly string[];
  mensagem: string | null;
}

export interface DadosDoCiclo {
  resultado: ResultadoExecucao;
  motivo: MotivoFalha | null;
  etapa: Etapa | null;
  statusHttp: number | null;
  ms: number;
  requisicoes: number;
  login: boolean;
  painelMudou: boolean;
  cartoes: number | null;
  viagensDetalhe: readonly string[];
  mudancas: number;
  falhasSeguidas: number | null;
}

export function novoIdDeExecucao(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(BYTES_DO_ID));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function idDeExecucaoValido(valor: string): boolean {
  return ID_EXECUCAO.test(valor);
}

export function listaFechada<T extends string>(valor: unknown, lista: readonly T[]): T | null {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor) ? (valor as T) : null;
}

export function motivoConhecido(valor: unknown): MotivoFalha | null {
  return listaFechada(valor, MOTIVOS);
}

export function etapaConhecida(valor: unknown): Etapa | null {
  return listaFechada(valor, ETAPAS);
}

export function resultadoConhecido(valor: unknown): ResultadoExecucao | null {
  return listaFechada(valor, RESULTADOS);
}

export function inteiroLimitado(valor: unknown, teto: number): number | null {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0) {
    return null;
  }
  return Math.min(valor, teto);
}

export function statusHttpValido(valor: unknown): number | null {
  return typeof valor === "number" && Number.isInteger(valor) && valor >= 100 && valor <= 599 ? valor : null;
}

export function viagensValidas(valores: readonly unknown[]): string[] {
  const saida: string[] = [];
  for (const valor of valores) {
    if (typeof valor === "string" && NUMERO_DE_VIAGEM.test(valor) && saida.length < MAXIMO_VIAGENS_NO_REGISTRO) {
      saida.push(valor);
    }
  }
  return saida;
}

export function nomeDaClasse(erro: unknown): string {
  if (typeof erro !== "object" || erro === null) {
    return "Error";
  }
  const construtor: unknown = (erro as { constructor?: unknown }).constructor;
  const nome = typeof construtor === "function" ? construtor.name : "";
  return NOME_DE_CLASSE.test(nome) ? nome : "Error";
}

export class Registro {
  readonly execucao: string;
  private emitidas = 0;

  constructor(execucao: string) {
    this.execucao = idDeExecucaoValido(execucao) ? execucao : "00000000";
  }

  private emitir(
    nivel: "info" | "error" | "warn",
    evento: EventoDeLog,
    campos: Record<string, unknown>,
    reservada = false,
  ): void {
    const limite = reservada ? MAXIMO_LINHAS_POR_EXECUCAO : MAXIMO_LINHAS_POR_EXECUCAO - 1;
    if (this.emitidas >= limite) {
      return;
    }
    this.emitidas += 1;
    const linha: Record<string, unknown> = {};
    for (const chave of CAMPOS_POR_EVENTO[evento]) {
      if (chave === "evento") {
        linha[chave] = evento;
      } else if (chave === "execucao") {
        linha[chave] = this.execucao;
      } else if (chave === "nivel") {
        linha[chave] = nivel;
      } else {
        linha[chave] = campos[chave] ?? null;
      }
    }
    const texto = JSON.stringify(linha);
    if (nivel === "error") {
      console.error(texto);
    } else if (nivel === "warn") {
      console.warn(texto);
    } else {
      console.log(texto);
    }
  }

  ciclo(dados: DadosDoCiclo): void {
    this.emitir(
      "info",
      "ciclo",
      {
        resultado: resultadoConhecido(dados.resultado) ?? "falhou",
        motivo: motivoConhecido(dados.motivo),
        etapa: etapaConhecida(dados.etapa),
        status_http: statusHttpValido(dados.statusHttp),
        ms: inteiroLimitado(dados.ms, MAXIMO_MS),
        requisicoes: inteiroLimitado(dados.requisicoes, MAXIMO_CONTADOR),
        login: dados.login,
        painel_mudou: dados.painelMudou,
        cartoes: inteiroLimitado(dados.cartoes, MAXIMO_CONTADOR),
        viagens_detalhe: viagensValidas(dados.viagensDetalhe),
        mudancas: inteiroLimitado(dados.mudancas, MAXIMO_CONTADOR),
        falhas_seguidas: inteiroLimitado(dados.falhasSeguidas, MAXIMO_CONTADOR),
      },
      true,
    );
  }

  requisicao(info: InfoRequisicao): void {
    this.emitir("info", "requisicao", {
      etapa: etapaConhecida(info.etapa),
      caminho: CAMINHO_PERMITIDO.test(info.caminho) ? info.caminho : null,
      status_http: statusHttpValido(info.status),
      ms: inteiroLimitado(info.ms, MAXIMO_MS),
      bytes: inteiroLimitado(info.bytes, Number.MAX_SAFE_INTEGER),
      saltos: inteiroLimitado(info.saltos, MAXIMO_CONTADOR),
      viagem: info.viagem !== null && NUMERO_DE_VIAGEM.test(info.viagem) ? info.viagem : null,
    });
  }

  login(diagnostico: DiagnosticoLogin, menu: boolean | null): void {
    const resultado = RESULTADO_DO_LOGIN.test(diagnostico.resultado ?? "") ? diagnostico.resultado : null;
    this.emitir("info", "login", {
      resultado,
      erros: inteiroLimitado(diagnostico.erros, MAXIMO_ERROS_DO_LOGIN),
      chaves: diagnostico.chaves.filter((chave) => CHAVE_DO_LOGIN.test(chave)).slice(0, MAXIMO_CHAVES_DO_LOGIN),
      mensagem_sce:
        resultado === "ERROR" && diagnostico.mensagem !== null
          ? diagnostico.mensagem.slice(0, MAXIMO_MENSAGEM_DO_LOGIN)
          : null,
      get_status: statusHttpValido(diagnostico.getStatus),
      post_status: statusHttpValido(diagnostico.postStatus),
      cookie: diagnostico.cookie,
      redir_info: diagnostico.redirInfo,
      json: diagnostico.json,
      tamanho: inteiroLimitado(diagnostico.tamanho, Number.MAX_SAFE_INTEGER),
      menu,
    });
  }

  falha(falha: FalhaRegistrada): void {
    const motivo = motivoConhecido(falha.motivo) ?? "erro_interno";
    const classe = falha.classe ?? "";
    this.emitir("error", "falha", {
      motivo,
      etapa: etapaConhecida(falha.etapa) ?? "ciclo",
      status_http: statusHttpValido(falha.status),
      campo: listaFechada(falha.campo, CAMPOS_PERMITIDOS),
      erro: motivo === "erro_interno" ? (NOME_DE_CLASSE.test(classe) ? classe : "Error") : null,
    });
  }

  aviso(tipo: TipoDeAviso, ate: number | null = null, classe: string | null = null): void {
    this.emitir("warn", "aviso", {
      tipo: listaFechada(tipo, TIPOS_DE_AVISO),
      ate: inteiroLimitado(ate, Number.MAX_SAFE_INTEGER),
      erro: classe !== null && NOME_DE_CLASSE.test(classe) ? classe : null,
    });
  }

  filaRecebida(navios: number, fontes: Record<string, string>, ms: number): void {
    const resumo: Record<string, string> = {};
    for (const nome of FONTES_DA_FILA) {
      resumo[nome] = fontes[nome] === "ok" ? "ok" : "falhou";
    }
    this.emitir("info", "fila_recebida", {
      navios: inteiroLimitado(navios, MAXIMO_NAVIOS_FILA),
      fontes: resumo,
      ms: inteiroLimitado(ms, MAXIMO_MS),
    });
  }

  filaRejeitada(motivo: MotivoDaFila, ms: number): void {
    this.emitir("warn", "fila_rejeitada", {
      motivo: listaFechada(motivo, MOTIVOS_DA_FILA),
      ms: inteiroLimitado(ms, MAXIMO_MS),
    });
  }
}
