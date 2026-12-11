import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MontadorDeEventos,
  amostraDoEvento,
  linhaDeRegistro,
  resumoDoEvento,
} from "../../scripts/eventos-tail.ts";

const SCRIPT = readFileSync(new URL("../../scripts/medir-cpu-prod.ts", import.meta.url), "utf8");
const SCRIPT_LOGS = readFileSync(new URL("../../scripts/logs.ts", import.meta.url), "utf8");
const PACOTE = readFileSync(new URL("../../package.json", import.meta.url), "utf8");

const LINHA_CICLO =
  '{"evento":"ciclo","execucao":"b3f1c2d4","nivel":"info","resultado":"falhou","motivo":"tempo_esgotado","etapa":"ternos","status_http":null,"ms":4210,"requisicoes":7,"login":false,"painel_mudou":true,"cartoes":14,"viagens_detalhe":["8299","8296"],"mudancas":3,"falhas_seguidas":1}';

const EVENTO = {
  outcome: "ok",
  scriptName: "porto",
  cpuTime: 4,
  wallTime: 3100,
  event: {
    cron: "* * * * *",
    scheduledTime: 1781000000000,
    request: { headers: { "cf-connecting-ip": "203.0.113.77", "user-agent": "SentinelaAgente/9" } },
  },
  logs: [
    { message: [LINHA_CICLO], level: "log", timestamp: 1 },
    { message: ["usuario=ney senha=segredo-123 PHPSESSID=abc"], level: "log", timestamp: 2 },
    { message: ['{"evento":"outro","senha":"x"}'], level: "log", timestamp: 3 },
  ],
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
    expect(amostras[0]).toMatchObject({ agendadoEm: 1781000000000, cpuTime: 4, wallTime: 3100, outcome: "ok" });
    expect(amostras[0]?.logs).toHaveLength(1);
    expect(JSON.parse(amostras[0]?.logs[0] ?? "{}")).toMatchObject({ evento: "ciclo", execucao: "b3f1c2d4", ms: 4210 });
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
    expect(texto).not.toContain("segredo-123");
    expect(texto).not.toContain("PHPSESSID");
  });

  it("deixa passar so as linhas de registro com os campos fixos", () => {
    const comExtra = JSON.stringify({ ...JSON.parse(LINHA_CICLO), senha: "segredo-123", cookie: "abc" });
    const linha = linhaDeRegistro(comExtra);
    expect(linha).not.toBeNull();
    expect(Object.keys(linha ?? {})).not.toContain("senha");
    expect(Object.keys(linha ?? {})).not.toContain("cookie");
    expect(linhaDeRegistro("texto solto")).toBeNull();
    expect(linhaDeRegistro('{"evento":"requisicao","execucao":"b3f1c2d4"}')).not.toBeNull();
    expect(linhaDeRegistro('{"evento":"x"}')).toBeNull();
  });

  it("formata uma linha por evento agendado a partir da saida indentada do tail", () => {
    const montador = new MontadorDeEventos();
    const eventoComFetch = { ...EVENTO, event: { request: { url: "https://x/api/login", headers: { "cf-connecting-ip": "203.0.113.77" } } } };
    const saidas: string[] = [];
    for (const evento of [eventoComFetch, EVENTO]) {
      for (const linha of JSON.stringify(evento, null, 2).split("\n")) {
        const amostra = montador.receber(linha);
        if (amostra !== null) {
          saidas.push(resumoDoEvento(amostra));
        }
      }
    }
    expect(saidas).toHaveLength(1);
    expect(saidas[0]).toContain("falhou motivo=tempo_esgotado etapa=ternos ms=4210 req=7 cpu=4ms");
    expect(saidas[0]).not.toContain("203.0.113.77");
    expect(saidas[0]).not.toContain("login");
  });

  it("mantem a linha de ciclo quando o evento tem 23 linhas de registro", () => {
    const requisicao = (indice: number): string =>
      `{"evento":"requisicao","execucao":"b3f1c2d4","nivel":"info","etapa":"painel","caminho":"/x","status_http":200,"ms":${String(indice)},"bytes":10,"saltos":0}`;
    const mensagens = [
      ...Array.from({ length: 16 }, (_, indice) => requisicao(indice)),
      '{"evento":"login","execucao":"b3f1c2d4"}',
      ...Array.from({ length: 5 }, () => '{"evento":"aviso","execucao":"b3f1c2d4","tipo":"login_em_espera"}'),
      LINHA_CICLO,
    ];
    expect(mensagens).toHaveLength(23);
    const evento = { ...EVENTO, logs: mensagens.map((message, indice) => ({ message: [message], level: "log", timestamp: indice })) };
    const amostra = amostraDoEvento(evento);
    expect(amostra?.logs).toHaveLength(23);
    const resumo = resumoDoEvento(amostra as NonNullable<typeof amostra>);
    expect(resumo).toContain("falhou motivo=tempo_esgotado etapa=ternos ms=4210 req=7");
    expect(resumo).toContain("aviso:login_em_espera");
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
    expect(SCRIPT_LOGS).not.toMatch(/writeFile|appendFile|createWriteStream|shell:\s*true/);
    expect(SCRIPT_LOGS).not.toMatch(/API_TOKEN|CLOUDFLARE_API|process\.env/i);
  });

  it("expoe npm run logs no package.json", () => {
    expect(PACOTE).toContain('"logs": "node scripts/logs.ts"');
  });
});
