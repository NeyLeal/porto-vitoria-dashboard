import { reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import worker from "../../src/index.ts";
import { afterEach, describe, expect, it } from "vitest";
import { ORIGEM } from "./apoio.ts";

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

afterEach(async () => {
  await reset();
});

function buscar(caminho: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new Request(`${ORIGEM}${caminho}`, init), env);
}

function conferirCabecalhos(resposta: Response): void {
  expect(resposta.headers.get("Content-Security-Policy")).toBe(CSP);
  expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(resposta.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(resposta.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
}

describe("cabecalhos e rotas pela entrada real", () => {
  it.each(["/", "/index.html", "/qualquer", "/rota/profunda"])(
    "serve o HTML de %s com os cabecalhos de seguranca",
    async (caminho) => {
      const resposta = await buscar(caminho);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("Content-Type")).toContain("text/html");
      expect(await resposta.text()).toContain('id="raiz"');
      conferirCabecalhos(resposta);
    },
  );

  it("serve arquivos estaticos com nosniff", async () => {
    const resposta = await buscar("/app.js");
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("responde 404 JSON com no-store em /api/inexistente, nunca o index.html", async () => {
    for (const caminho of ["/api/inexistente", "/api", "/api/", "/api/login/extra"]) {
      const resposta = await buscar(caminho);
      expect(resposta.status).toBe(404);
      expect(resposta.headers.get("Content-Type")).toContain("application/json");
      expect(resposta.headers.get("Cache-Control")).toBe("no-store");
      expect(await resposta.json()).toEqual({
        erro: "nao_encontrado",
        mensagem: "Recurso não encontrado.",
      });
      conferirCabecalhos(resposta);
    }
  });

  it("aplica no-store e cabecalhos em erros e respostas da API", async () => {
    const semSessao = await buscar("/api/sessao");
    expect(semSessao.status).toBe(401);
    expect(semSessao.headers.get("Cache-Control")).toBe("no-store");
    conferirCabecalhos(semSessao);
    const origem = await buscar("/api/login", { method: "POST", body: "{}" });
    expect(origem.status).toBe(403);
    expect(origem.headers.get("Cache-Control")).toBe("no-store");
    const logout = await buscar("/api/logout", { method: "POST", headers: { Origin: ORIGEM } });
    expect(logout.status).toBe(204);
    expect(logout.headers.get("Cache-Control")).toBe("no-store");
  });

  it("responde 405 para metodo errado na API e fora dela", async () => {
    const api = await buscar("/api/login");
    expect(api.status).toBe(405);
    expect(api.headers.get("Allow")).toBe("POST");
    expect((await buscar("/api/sessao", { method: "POST", headers: { Origin: ORIGEM } })).status).toBe(405);
    expect((await buscar("/", { method: "POST", headers: { Origin: ORIGEM } })).status).toBe(405);
  });

  it("nao deixa a requisicao de assets fora do Worker", async () => {
    const resposta = await buscar("/index.html", { method: "HEAD" });
    expect(resposta.status).toBe(200);
    conferirCabecalhos(resposta);
  });
});
