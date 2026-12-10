import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { comporAgora } from "../src/coleta/composicao.ts";
import { montarCorpo } from "../src/coleta/consolidacao.ts";
import { FONTES, decodificar } from "../src/coleta/fontes.ts";
import { interpretarLineup } from "../src/coleta/parserLineup.ts";
import type { FonteId, StatusPorFonte } from "../src/coleta/tipos.ts";
import { ITERACOES_PBKDF2 } from "../src/constantes.ts";
import { derivarHash } from "../src/senha.ts";

const AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "amostras");
const REPETICOES = 500;
const LIMITE_MS = 10;
const META_MS = 5;
const ARQUIVOS: Record<FonteId, string> = {
  atracados: "atracado.html",
  barra: "barra.html",
  esperados: "esperado.html",
  lineup: "lineup.html",
  bercos_agora: "painel.json",
  bercos_agenda: "agenda.json",
};
const AGORA = new Date("2026-12-09T10:30:00-03:00");

interface Medicao {
  etapa: string;
  mediaMs: number;
}

async function medir(etapa: string, repeticoes: number, tarefa: () => void | Promise<void>): Promise<Medicao> {
  await tarefa();
  const inicio = process.cpuUsage();
  for (let indice = 0; indice < repeticoes; indice += 1) {
    await tarefa();
  }
  const gasto = process.cpuUsage(inicio);
  return { etapa, mediaMs: (gasto.user + gasto.system) / 1000 / repeticoes };
}

function formatar(medicao: Medicao): string {
  let veredito = "NAO CABE";
  if (medicao.mediaMs <= META_MS) {
    veredito = "cabe (meta)";
  } else if (medicao.mediaMs <= LIMITE_MS) {
    veredito = "cabe";
  }
  return `${medicao.etapa.padEnd(42)} ${medicao.mediaMs.toFixed(2).padStart(7)} ms   ${veredito}`;
}

async function principal(): Promise<void> {
  const bytes = new Map<FonteId, Buffer>();
  for (const fonte of FONTES) {
    bytes.set(fonte.id, readFileSync(join(AMOSTRAS, ARQUIVOS[fonte.id])));
  }
  const dados: Record<string, unknown> = {};
  const medicoes: Medicao[] = [];
  for (const fonte of FONTES) {
    const conteudo = bytes.get(fonte.id) ?? Buffer.alloc(0);
    const inicioFrio = performance.now();
    createHash("sha256").update(conteudo).digest("hex");
    fonte.interpretar(decodificar(conteudo, fonte.codificacao));
    medicoes.push({
      etapa: `fonte ${fonte.id} (1a execucao a frio, relogio)`,
      mediaMs: performance.now() - inicioFrio,
    });
  }
  const sal = new TextEncoder().encode("0123456789abcdef");
  medicoes.push(
    await medir(`login (PBKDF2 ${String(ITERACOES_PBKDF2)} iteracoes)`, REPETICOES, async () => {
      await derivarHash("senha-de-medicao-123", sal, ITERACOES_PBKDF2);
    }),
  );
  for (const fonte of FONTES) {
    const conteudo = bytes.get(fonte.id) ?? Buffer.alloc(0);
    medicoes.push(
      await medir(`fonte ${fonte.id} (hash+leitura+validacao)`, REPETICOES, () => {
        createHash("sha256").update(conteudo).digest("hex");
        dados[fonte.id] = fonte.interpretar(decodificar(conteudo, fonte.codificacao));
      }),
    );
    medicoes.push(
      await medir(`fonte ${fonte.id} (so hash, corpo igual)`, REPETICOES, () => {
        createHash("sha256").update(conteudo).digest("hex");
      }),
    );
  }
  const lineup = bytes.get("lineup") ?? Buffer.alloc(0);
  medicoes.push(
    await medir("referencia: lineup lendo o documento inteiro", REPETICOES, () => {
      interpretarLineup(decodificar(lineup, "iso-8859-1"));
    }),
  );
  const status = Object.fromEntries(FONTES.map((fonte) => [fonte.id, "ok"])) as StatusPorFonte;
  let corpo = "";
  medicoes.push(
    await medir("consolidacao das seis fontes", REPETICOES, () => {
      corpo = montarCorpo(dados, status, AGORA);
    }),
  );
  medicoes.push(
    await medir("resposta de /api/agora (composicao)", REPETICOES, () => {
      comporAgora(corpo, "2026-12-09T10:30:00-03:00", "2026-12-09T10:35:00-03:00");
    }),
  );
  console.log(`CPU medida em Node com process.cpuUsage, ${String(REPETICOES)} repeticoes por etapa (nao e a CPU de producao)`);
  console.log(`tamanho do corpo consolidado: ${String(Buffer.byteLength(corpo))} bytes`);
  for (const medicao of medicoes) {
    console.log(formatar(medicao));
  }
}

await principal();
