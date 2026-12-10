import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER = join(RAIZ, "node_modules", "wrangler", "bin", "wrangler.js");
const LIMITE_MS = 10;
const PADRAO_EVENTOS = 12;
const MAXIMO_EVENTOS = 100;

interface Amostra {
  cpuTime: number;
  wallTime: number;
  outcome: string;
}

function eventosDesejados(): number {
  const pedido = Number(process.argv[2] ?? PADRAO_EVENTOS);
  return Number.isInteger(pedido) && pedido >= 1 && pedido <= MAXIMO_EVENTOS ? pedido : PADRAO_EVENTOS;
}

function amostraAgendada(linha: string): Amostra | null {
  let evento: unknown;
  try {
    evento = JSON.parse(linha);
  } catch {
    return null;
  }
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
  return { cpuTime: cpu, wallTime: parede, outcome: resultado.replace(/[^A-Za-z]/g, "").slice(0, 40) };
}

function resumir(amostras: Amostra[]): void {
  const ordenadas = amostras.map((amostra) => amostra.cpuTime).sort((a, b) => a - b);
  const maior = ordenadas[ordenadas.length - 1] ?? 0;
  const media = ordenadas.reduce((soma, valor) => soma + valor, 0) / Math.max(ordenadas.length, 1);
  console.log(`eventos agendados: ${String(amostras.length)}, media ${media.toFixed(1)} ms, maior ${String(maior)} ms`);
  console.log(maior <= LIMITE_MS ? `todos dentro de ${String(LIMITE_MS)} ms` : `ha execucoes acima de ${String(LIMITE_MS)} ms`);
}

function principal(): void {
  const alvo = eventosDesejados();
  const amostras: Amostra[] = [];
  const filho = spawn(process.execPath, [WRANGLER, "tail", "--format", "json"], {
    cwd: RAIZ,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const linhas = createInterface({ input: filho.stdout });
  console.log(`aguardando ${String(alvo)} execucoes agendadas (uma a cada 5 minutos); Ctrl+C encerra`);
  linhas.on("line", (linha) => {
    const amostra = amostraAgendada(linha);
    if (amostra === null) {
      return;
    }
    amostras.push(amostra);
    console.log(`cpuTime ${String(amostra.cpuTime)} ms, wallTime ${String(amostra.wallTime)} ms, outcome ${amostra.outcome}`);
    if (amostras.length >= alvo) {
      filho.kill();
    }
  });
  filho.on("close", () => {
    resumir(amostras);
  });
  process.on("SIGINT", () => {
    filho.kill();
  });
}

principal();
