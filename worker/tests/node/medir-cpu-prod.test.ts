import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SCRIPT = readFileSync(new URL("../../scripts/medir-cpu-prod.ts", import.meta.url), "utf8");
const PACOTE = readFileSync(new URL("../../package.json", import.meta.url), "utf8");

describe("medicao de CPU em producao", () => {
  it("expoe o comando no package.json", () => {
    expect(PACOTE).toContain('"medir-cpu-prod": "node scripts/medir-cpu-prod.ts"');
  });

  it("le so eventos agendados e mostra apenas cpuTime, wallTime e outcome", () => {
    expect(SCRIPT).toMatch(/cron|scheduledTime/);
    expect(SCRIPT).toContain("cpuTime");
    expect(SCRIPT).toContain("wallTime");
    expect(SCRIPT).toContain("outcome");
  });

  it("nao grava arquivo, nao usa shell e nao toca em token", () => {
    expect(SCRIPT).not.toMatch(/writeFile|appendFile|createWriteStream|shell:\s*true/);
    expect(SCRIPT).not.toMatch(/API_TOKEN|CLOUDFLARE_API|process\.env/i);
  });
});
