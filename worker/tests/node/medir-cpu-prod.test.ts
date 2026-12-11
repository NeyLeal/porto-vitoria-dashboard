import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MontadorDeEventos, amostraDoEvento } from "../../scripts/eventos-tail.ts";

const SCRIPT = readFileSync(new URL("../../scripts/medir-cpu-prod.ts", import.meta.url), "utf8");
const PACOTE = readFileSync(new URL("../../package.json", import.meta.url), "utf8");

const EVENTO = {
  outcome: "ok",
  scriptName: "porto",
  cpuTime: 4,
  wallTime: 3100,
  event: {
    cron: "*/2 * * * *",
    scheduledTime: 1781000000000,
    request: { headers: { "cf-connecting-ip": "203.0.113.77", "user-agent": "SentinelaAgente/9" } },
  },
  logs: [{ message: ['{"fonte":"sce","status":"ok","ms":3100}'], level: "log", timestamp: 1 }],
};

describe("medicao de CPU em producao", () => {
  it("expoe o comando no package.json", () => {
    expect(PACOTE).toContain('"medir-cpu-prod": "node scripts/medir-cpu-prod.ts"');
  });

  it("monta o objeto JSON que o wrangler imprime em varias linhas", () => {
    const montador = new MontadorDeEventos();
    const linhas = JSON.stringify(EVENTO, null, 2).split("\n");
    const resultados = linhas.map((linha) => montador.receber(linha));
    const amostras = resultados.filter((amostra) => amostra !== null);
    expect(amostras).toHaveLength(1);
    expect(amostras[0]).toEqual({
      cpuTime: 4,
      wallTime: 3100,
      outcome: "ok",
      logs: ['{"fonte":"sce","status":"ok","ms":3100}'],
    });
  });

  it("nunca devolve IP nem navegador", () => {
    const montador = new MontadorDeEventos();
    let amostra = null;
    for (const linha of JSON.stringify(EVENTO, null, 2).split("\n")) {
      amostra = montador.receber(linha) ?? amostra;
    }
    const texto = JSON.stringify(amostra);
    expect(texto).not.toContain("203.0.113.77");
    expect(texto).not.toContain("SentinelaAgente");
  });

  it("ignora linhas soltas e eventos que nao sao agendados", () => {
    const montador = new MontadorDeEventos();
    expect(montador.receber("Successfully created tail")).toBeNull();
    expect(montador.receber(JSON.stringify({ outcome: "ok", cpuTime: 1, wallTime: 1, event: { request: {} } }))).toBeNull();
    expect(amostraDoEvento(null)).toBeNull();
  });

  it("descarta o acumulado quando passa do limite", () => {
    const montador = new MontadorDeEventos();
    expect(montador.receber("{")).toBeNull();
    for (let indice = 0; indice < 30; indice += 1) {
      montador.receber(`"x${String(indice)}": "${"a".repeat(100000)}",`);
    }
    const posterior = montador.receber(JSON.stringify(EVENTO));
    expect(posterior?.cpuTime).toBe(4);
  });

  it("nao grava arquivo, nao usa shell e nao toca em token", () => {
    expect(SCRIPT).not.toMatch(/writeFile|appendFile|createWriteStream|shell:\s*true/);
    expect(SCRIPT).not.toMatch(/API_TOKEN|CLOUDFLARE_API|process\.env/i);
  });
});
