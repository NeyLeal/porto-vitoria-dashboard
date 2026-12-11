import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const RAIZ = join(import.meta.dirname, "..", "..");
const TEXTO = readFileSync(join(RAIZ, "..", ".github", "workflows", "worker.yml"), "utf8");
const FLUXO = parse(TEXTO) as {
  on: Record<string, { branches?: string[]; paths?: string[] } | null>;
  permissions: Record<string, string>;
  concurrency: Record<string, unknown>;
  jobs: Record<string, { permissions?: unknown; steps: Record<string, unknown>[]; "timeout-minutes": number }>;
};
const PASSOS = Object.values(FLUXO.jobs)[0]?.steps ?? [];
const SECRETS_DO_WORKER = ["USUARIO_PORTO", "SENHA_PORTO", "SESSAO_CHAVE", "USUARIOS"];

function usosSemSha(texto: string): string[] {
  const fluxo = parse(texto) as { jobs: Record<string, { steps: { uses?: string }[] }> };
  return Object.values(fluxo.jobs)
    .flatMap((job) => job.steps.flatMap((passo) => (passo.uses === undefined ? [] : [passo.uses])))
    .filter((uso) => !/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/.test(uso));
}

function usos(): string[] {
  return PASSOS.flatMap((passo) => (typeof passo.uses === "string" ? [passo.uses] : []));
}

describe("workflow worker.yml", () => {
  it("dispara so em push na main com worker ou web e manualmente", () => {
    expect(Object.keys(FLUXO.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(FLUXO.on.push?.branches).toEqual(["main"]);
    expect(FLUXO.on.push?.paths).toEqual(["worker/**", "web/**"]);
  });

  it("nao usa gatilhos de pull request nem de terceiros", () => {
    expect(TEXTO).not.toMatch(/pull_request/);
    expect(TEXTO).not.toMatch(/issue_comment|workflow_run|pull_request_target/);
  });

  it("usa Node 22, permissao minima e concorrencia sem cancelar", () => {
    expect(FLUXO.permissions).toEqual({ contents: "read" });
    expect(Object.values(FLUXO.jobs).every((job) => job.permissions === undefined)).toBe(true);
    expect(FLUXO.concurrency["cancel-in-progress"]).toBe(false);
    const node = PASSOS.find((passo) => String(passo.uses).startsWith("actions/setup-node@"));
    expect((node?.with as Record<string, unknown>)["node-version"]).toBe(22);
  });

  it("fixa todas as actions por SHA de 40 caracteres, inclusive o wrangler-action", () => {
    const lista = usos();
    expect(lista.length).toBeGreaterThanOrEqual(3);
    for (const uso of lista) {
      expect(uso).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
    expect(lista.some((uso) => uso.startsWith("cloudflare/wrangler-action@"))).toBe(true);
    expect(TEXTO).not.toMatch(/@v\d/);
  });

  it("reprova um YAML com action fora de SHA", () => {
    const ruim = [
      "jobs:",
      "  a:",
      "    steps:",
      "      - uses: cloudflare/wrangler-action@v3",
      "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
      "      - uses: actions/setup-node@abc123",
    ].join("\n");
    expect(usosSemSha(ruim)).toEqual(["cloudflare/wrangler-action@v3", "actions/setup-node@abc123"]);
    expect(usosSemSha(TEXTO)).toEqual([]);
  });

  it("nao persiste credenciais do checkout", () => {
    const checkout = PASSOS.find((passo) => String(passo.uses).startsWith("actions/checkout@"));
    expect((checkout?.with as Record<string, unknown>)["persist-credentials"]).toBe(false);
  });

  it("usa os secrets do Cloudflare so no passo de deploy e so por secrets.", () => {
    const indice = PASSOS.findIndex((passo) => String(passo.uses).startsWith("cloudflare/wrangler-action@"));
    expect(indice).toBe(PASSOS.length - 1);
    const deploy = PASSOS[indice] as { with: Record<string, string> };
    expect(deploy.with.apiToken).toBe("${{ secrets.CLOUDFLARE_API_TOKEN }}");
    expect(deploy.with.accountId).toBe("${{ secrets.CLOUDFLARE_ACCOUNT_ID }}");
    const outros = JSON.stringify(PASSOS.slice(0, indice));
    expect(outros).not.toContain("secrets.");
    expect(outros).not.toContain("CLOUDFLARE");
    expect([...TEXTO.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]).sort()).toEqual([
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_API_TOKEN",
    ]);
  });

  it("nao cita nenhum secret do Worker no YAML", () => {
    for (const nome of SECRETS_DO_WORKER) {
      expect(TEXTO).not.toContain(nome);
    }
  });

  it("so publica depois de lint, tipos e testes", () => {
    const comandos = PASSOS.map((passo) => String(passo.run ?? passo.uses));
    const posicao = (trecho: string): number => comandos.findIndex((comando) => comando.includes(trecho));
    expect(posicao("npm run lint")).toBeGreaterThan(-1);
    expect(posicao("npm run lint")).toBeLessThan(posicao("npm run typecheck"));
    expect(posicao("npm run typecheck")).toBeLessThan(posicao("npm test"));
    expect(posicao("npm test")).toBeLessThan(posicao("cloudflare/wrangler-action"));
    expect(posicao("npm run build")).toBeLessThan(posicao("cloudflare/wrangler-action"));
  });

  it("instala dependencias do lockfile sem scripts", () => {
    const instalacoes = PASSOS.filter((passo) => typeof passo.run === "string" && passo.run.includes("npm ci"));
    expect(instalacoes).toHaveLength(2);
    for (const passo of instalacoes) {
      expect(String(passo.run)).toContain("--ignore-scripts");
    }
  });
});

describe("pacote do Worker", () => {
  const pacote = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  it("fixa versoes exatas e mantem o lockfile", () => {
    const todas = { ...pacote.dependencies, ...pacote.devDependencies };
    expect(Object.keys(todas).length).toBeGreaterThan(0);
    for (const versao of Object.values(todas)) {
      expect(versao).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(readFileSync(join(RAIZ, "package-lock.json"), "utf8")).toContain('"lockfileVersion"');
  });
});

describe("wrangler.jsonc", () => {
  const producao = JSON.parse(readFileSync(join(RAIZ, "wrangler.jsonc"), "utf8")) as Record<string, unknown>;
  const teste = JSON.parse(readFileSync(join(RAIZ, "wrangler.test.jsonc"), "utf8")) as Record<string, unknown>;

  it("serve o site pelo Worker antes dos assets e usa Durable Object com SQLite", () => {
    const assets = producao.assets as Record<string, unknown>;
    expect(assets.run_worker_first).toBe(true);
    expect(assets.not_found_handling).toBe("single-page-application");
    expect(assets.binding).toBe("ASSETS");
    expect(assets.directory).toBe("../web/dist");
    expect(producao.name).toBe("porto");
    expect(producao.workers_dev).toBe(true);
    expect(producao.migrations).toEqual([{ tag: "v1", new_sqlite_classes: ["Armazenamento"] }]);
  });

  it("agenda a coleta a cada minuto", () => {
    expect(producao.triggers).toEqual({ crons: ["* * * * *"] });
  });

  it("liga a observabilidade sem o log automatico de invocacao", () => {
    expect(producao.observability).toEqual({
      enabled: true,
      head_sampling_rate: 1,
      logs: { invocation_logs: false },
    });
    expect(teste.observability).toEqual(producao.observability);
  });

  it("mantem a configuracao de teste igual a de producao fora do diretorio e da conta", () => {
    const resto = { ...producao };
    delete resto.account_id;
    delete resto.$schema;
    const assetsProducao = resto.assets as Record<string, unknown>;
    const esperado = { ...resto, assets: { ...assetsProducao, directory: "./tests/assets" } };
    expect(teste).toEqual(esperado);
  });

  it("nao guarda secrets nas variaveis", () => {
    const variaveis = Object.keys(producao.vars as Record<string, unknown>);
    expect(variaveis).toEqual(["ORIGEM_PERMITIDA"]);
  });
});
