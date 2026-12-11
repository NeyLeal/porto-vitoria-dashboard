export interface Amostra {
  cpuTime: number;
  wallTime: number;
  outcome: string;
  logs: string[];
}

const MAXIMO_BUFFER = 2 * 1024 * 1024;
const MAXIMO_LOGS = 10;
const MAXIMO_LOG = 300;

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
    if (texto !== null) {
      saida.push(texto.replace(/[\p{Cc}\p{Cf}]/gu, " ").slice(0, MAXIMO_LOG));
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
  return {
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
