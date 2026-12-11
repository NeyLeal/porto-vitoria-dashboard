import { CAMPOS_POR_EVENTO, EVENTOS_DE_LOG, MAXIMO_LINHAS_POR_EXECUCAO } from "../src/registro.ts";
import type { EventoDeLog } from "../src/registro.ts";

export type ValorDeLog = string | number | boolean | null | string[];
export type LinhaDeLog = Record<string, ValorDeLog>;

export interface Amostra {
  agendadoEm: number | null;
  cpuTime: number;
  wallTime: number;
  outcome: string;
  logs: string[];
}

const MAXIMO_BUFFER = 2 * 1024 * 1024;
const MAXIMO_LOGS = MAXIMO_LINHAS_POR_EXECUCAO;

function textoDoLog(valor: unknown): string | null {
  if (typeof valor === "string") {
    return valor;
  }
  if (Array.isArray(valor)) {
    const partes = valor.filter((parte): parte is string => typeof parte === "string");
    return partes.length === 0 ? null : partes.join(" ");
  }
  return null;
}

function valorSeguro(valor: unknown): ValorDeLog | undefined {
  if (valor === null || typeof valor === "boolean") {
    return valor;
  }
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : undefined;
  }
  if (typeof valor === "string") {
    return valor.replace(/[\p{Cc}\p{Cf}]/gu, " ").slice(0, 120);
  }
  if (Array.isArray(valor) && valor.every((item) => typeof item === "string")) {
    return valor.slice(0, 4).map((item: string) => item.replace(/[\p{Cc}\p{Cf}]/gu, " ").slice(0, 20));
  }
  return undefined;
}

export function linhaDeRegistro(texto: string): LinhaDeLog | null {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof bruto !== "object" || bruto === null || Array.isArray(bruto)) {
    return null;
  }
  const origem = bruto as Record<string, unknown>;
  const evento = origem["evento"];
  if (typeof evento !== "string" || !(EVENTOS_DE_LOG as readonly string[]).includes(evento)) {
    return null;
  }
  const saida: LinhaDeLog = {};
  for (const campo of CAMPOS_POR_EVENTO[evento as EventoDeLog]) {
    const valor = valorSeguro(origem[campo]);
    saida[campo] = valor === undefined ? null : valor;
  }
  return saida;
}

function logsDoEvento(registro: Record<string, unknown>): string[] {
  const bruto = registro["logs"];
  if (!Array.isArray(bruto)) {
    return [];
  }
  const saida: string[] = [];
  for (const item of bruto.slice(0, MAXIMO_LOGS)) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const texto = textoDoLog((item as Record<string, unknown>)["message"]);
    const linha = texto === null ? null : linhaDeRegistro(texto);
    if (linha !== null) {
      saida.push(JSON.stringify(linha));
    }
  }
  return saida;
}

export function amostraDoEvento(evento: unknown): Amostra | null {
  if (typeof evento !== "object" || evento === null) {
    return null;
  }
  const registro = evento as Record<string, unknown>;
  const detalhe = registro["event"];
  const agendado =
    typeof detalhe === "object" && detalhe !== null && ("cron" in detalhe || "scheduledTime" in detalhe);
  const cpu = registro["cpuTime"];
  const parede = registro["wallTime"];
  const resultado = registro["outcome"];
  if (!agendado || typeof cpu !== "number" || typeof parede !== "number" || typeof resultado !== "string") {
    return null;
  }
  const horario = (detalhe as Record<string, unknown>)["scheduledTime"];
  return {
    agendadoEm: typeof horario === "number" && Number.isFinite(horario) ? horario : null,
    cpuTime: cpu,
    wallTime: parede,
    outcome: resultado.replace(/[^A-Za-z]/g, "").slice(0, 40),
    logs: logsDoEvento(registro),
  };
}

export class MontadorDeEventos {
  private acumulado = "";

  receber(linha: string): Amostra | null {
    if (this.acumulado === "" && !linha.trimStart().startsWith("{")) {
      return null;
    }
    this.acumulado += `${linha}\n`;
    if (this.acumulado.length > MAXIMO_BUFFER) {
      this.acumulado = "";
      return null;
    }
    let evento: unknown;
    try {
      evento = JSON.parse(this.acumulado);
    } catch {
      return null;
    }
    this.acumulado = "";
    return amostraDoEvento(evento);
  }
}

function campoTexto(linha: LinhaDeLog | undefined, campo: string): string {
  const valor = linha?.[campo];
  return valor === null || valor === undefined ? "-" : String(valor);
}

function hora(momento: number | null): string {
  if (momento === null) {
    return "--:--:--";
  }
  return new Date(momento).toLocaleTimeString("pt-BR", { hour12: false, timeZone: "America/Sao_Paulo" });
}

export function resumoDoEvento(amostra: Amostra): string {
  const linhas = amostra.logs
    .map((texto) => linhaDeRegistro(texto))
    .filter((linha): linha is LinhaDeLog => linha !== null);
  const ciclo = linhas.find((linha) => linha["evento"] === "ciclo");
  const extras = linhas
    .filter((linha) => linha["evento"] === "falha" || linha["evento"] === "aviso")
    .map((linha) =>
      linha["evento"] === "aviso"
        ? `aviso:${campoTexto(linha, "tipo")}`
        : `falha:${campoTexto(linha, "motivo")}/${campoTexto(linha, "etapa")}`,
    );
  const partes = [
    hora(amostra.agendadoEm),
    campoTexto(ciclo, "resultado"),
    `motivo=${campoTexto(ciclo, "motivo")}`,
    `etapa=${campoTexto(ciclo, "etapa")}`,
    `ms=${campoTexto(ciclo, "ms")}`,
    `req=${campoTexto(ciclo, "requisicoes")}`,
    `cpu=${String(amostra.cpuTime)}ms`,
    ...extras,
  ];
  return partes.join(" ");
}
