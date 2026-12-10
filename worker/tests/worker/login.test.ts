import { reset } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Armazenamento } from "../../src/armazenamento.ts";
import { normalizarUsuario } from "../../src/normalizar.ts";
import type { Ambiente } from "../../src/ambiente.ts";
import {
  CHAVE,
  SENHA_ANA,
  SENHA_NEY,
  chamar,
  cookieDe,
  login,
  montarAmbiente,
  montarUsuarios,
  pedido,
  usuariosDe,
} from "./apoio.ts";

let ambiente: Ambiente;
const INICIO = new Date("2026-12-10T12:00:00-03:00");

beforeAll(async () => {
  ambiente = montarAmbiente(await montarUsuarios());
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("login", () => {
  it("responde 204 e cookie de sessao com os atributos exigidos", async () => {
    const resposta = await login(ambiente, "ney", SENHA_NEY);
    expect(resposta.status).toBe(204);
    const cookie = resposta.headers.get("Set-Cookie") ?? "";
    expect(cookie).toMatch(/^sessao=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+; /);
    expect(cookie).toContain("Max-Age=43200");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Strict");
  });

  it("gera um identificador novo a cada login", async () => {
    const primeiro = cookieDe(await login(ambiente, "ney", SENHA_NEY));
    const segundo = cookieDe(await login(ambiente, "ney", SENHA_NEY));
    expect(primeiro).not.toBe(segundo);
  });

  it("usa resposta identica para senha errada e usuario inexistente e calcula hash nos dois", async () => {
    const espiao = vi.spyOn(crypto.subtle, "deriveBits");
    const errada = await login(ambiente, "ney", "senha-errada-123");
    const inexistente = await login(ambiente, "fantasma", "senha-errada-123");
    expect(errada.status).toBe(401);
    expect(inexistente.status).toBe(401);
    expect(await errada.text()).toBe(await inexistente.text());
    expect(espiao).toHaveBeenCalledTimes(2);
  });

  it("devolve 401 credenciais_invalidas com o corpo do contrato", async () => {
    const resposta = await login(ambiente, "ney", "senha-errada-123");
    expect(await resposta.json()).toEqual({
      erro: "credenciais_invalidas",
      mensagem: "Usuário ou senha inválidos.",
    });
  });

  it("bloqueia a sexta tentativa mesmo com a senha certa e informa Retry-After", async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await login(ambiente, "ney", "senha-errada-123")).status).toBe(401);
    }
    const bloqueada = await login(ambiente, "ney", SENHA_NEY);
    expect(bloqueada.status).toBe(429);
    expect(Number(bloqueada.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(Number(bloqueada.headers.get("Retry-After"))).toBeLessThanOrEqual(900);
    expect(await bloqueada.json()).toEqual({
      erro: "bloqueado",
      mensagem: "Muitas tentativas. Tente de novo em 15 minutos.",
    });
  });

  it("desbloqueia depois de 15 minutos com o relogio controlado", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    for (let i = 0; i < 5; i += 1) {
      await login(ambiente, "ney", "senha-errada-123");
    }
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(429);
    vi.setSystemTime(new Date(INICIO.getTime() + 14 * 60000));
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(429);
    vi.setSystemTime(new Date(INICIO.getTime() + 15 * 60000 + 1000));
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(204);
  });

  it("zera o contador com um acerto", async () => {
    for (let i = 0; i < 4; i += 1) {
      await login(ambiente, "ney", "senha-errada-123");
    }
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(204);
    for (let i = 0; i < 4; i += 1) {
      expect((await login(ambiente, "ney", "senha-errada-123")).status).toBe(401);
    }
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(204);
  });

  it("bloqueia nomes que nao existem do mesmo jeito", async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await login(ambiente, "fantasma", "senha-errada-123")).status).toBe(401);
    }
    expect((await login(ambiente, "fantasma", "senha-errada-123")).status).toBe(429);
  });

  it("conta Ney, espacos e NEY no mesmo bloqueio", async () => {
    await login(ambiente, "Ney", "x1");
    await login(ambiente, " ney ", "x2");
    await login(ambiente, "NEY", "x3");
    await login(ambiente, "nEy", "x4");
    await login(ambiente, "ney", "x5");
    expect((await login(ambiente, " NEY ", SENHA_NEY)).status).toBe(429);
    expect(normalizarUsuario("Ｎｅｙ")).toBe("ney");
  });

  it("separa o bloqueio de usuarios diferentes", async () => {
    for (let i = 0; i < 5; i += 1) {
      await login(ambiente, "ney", "senha-errada-123");
    }
    expect((await login(ambiente, "ana", SENHA_ANA)).status).toBe(204);
  });

  it("permite no maximo 5 respostas 401 em 20 tentativas paralelas", async () => {
    const respostas = await Promise.all(
      Array.from({ length: 20 }, () => login(ambiente, "ney", "senha-errada-123")),
    );
    const status = respostas.map((resposta) => resposta.status);
    expect(status.filter((codigo) => codigo === 401)).toHaveLength(5);
    expect(status.filter((codigo) => codigo === 429)).toHaveLength(15);
  });

  it("nao calcula hash no 429 nem no 400", async () => {
    for (let i = 0; i < 5; i += 1) {
      await login(ambiente, "ney", "senha-errada-123");
    }
    const espiao = vi.spyOn(crypto.subtle, "deriveBits");
    expect((await login(ambiente, "ney", SENHA_NEY)).status).toBe(429);
    expect(
      (await chamar(ambiente, pedido("/api/login", { corpo: { usuario: 1, senha: "x" } }))).status,
    ).toBe(400);
    expect(espiao).not.toHaveBeenCalled();
  });

  it("recusa corpo acima de 4 KB com 400 e sem hash", async () => {
    const espiao = vi.spyOn(crypto.subtle, "deriveBits");
    const grande = JSON.stringify({ usuario: "ney", senha: "a".repeat(5000) });
    const resposta = await chamar(ambiente, pedido("/api/login", { corpo: grande }));
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({
      erro: "entrada_invalida",
      mensagem: "Informe usuário e senha.",
    });
    expect(espiao).not.toHaveBeenCalled();
  });

  it("recusa corpo grande mesmo sem Content-Length", async () => {
    const fluxo = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(new TextEncoder().encode(`{"usuario":"ney","senha":"${"a".repeat(6000)}"}`));
        controlador.close();
      },
    });
    const requisicao = new Request("https://porto.painelportovix.workers.dev/api/login", {
      method: "POST",
      headers: { Origin: "https://porto.painelportovix.workers.dev" },
      body: fluxo,
      duplex: "half",
    } as RequestInit);
    const resposta = await chamar(ambiente, requisicao);
    expect(resposta.status).toBe(400);
  });

  it.each([
    ["json invalido", "{nao-e-json"],
    ["lista", "[]"],
    ["usuario numerico", JSON.stringify({ usuario: 1, senha: "x" })],
    ["senha numerica", JSON.stringify({ usuario: "ney", senha: 1 })],
    ["sem senha", JSON.stringify({ usuario: "ney" })],
    ["usuario vazio", JSON.stringify({ usuario: "   ", senha: "x" })],
    ["usuario com mais de 64 caracteres", JSON.stringify({ usuario: "u".repeat(65), senha: "x" })],
    ["senha vazia", JSON.stringify({ usuario: "ney", senha: "" })],
    ["senha com mais de 256 caracteres", JSON.stringify({ usuario: "ney", senha: "s".repeat(257) })],
  ])("responde 400 para %s", async (_nome, corpo) => {
    const resposta = await chamar(ambiente, pedido("/api/login", { corpo }));
    expect(resposta.status).toBe(400);
  });

  it("aceita senha de 256 caracteres e usuario de 64", async () => {
    const resposta = await login(ambiente, "u".repeat(64), "s".repeat(256));
    expect(resposta.status).toBe(401);
  });

  it("recusa POST de outra origem, sem Origin e com Origin null", async () => {
    const corpo = { usuario: "ney", senha: SENHA_NEY };
    expect(
      (await chamar(ambiente, pedido("/api/login", { corpo, origem: "https://outro.exemplo" }))).status,
    ).toBe(403);
    expect((await chamar(ambiente, pedido("/api/login", { corpo, origem: null }))).status).toBe(403);
    expect((await chamar(ambiente, pedido("/api/login", { corpo, origem: "null" }))).status).toBe(403);
    expect(
      (await chamar(ambiente, pedido("/api/logout", { metodo: "POST", origem: null }))).status,
    ).toBe(403);
  });

  it("usa a origem configurada e nao o Host da requisicao", async () => {
    const outra = montarAmbiente(usuariosDe(ambiente), {
      ORIGEM_PERMITIDA: "https://outro.exemplo",
    });
    const resposta = await chamar(
      outra,
      pedido("/api/login", { corpo: { usuario: "ney", senha: SENHA_NEY }, origem: "https://porto.painelportovix.workers.dev" }),
    );
    expect(resposta.status).toBe(403);
  });

  it("falha fechado com 500 generico quando SESSAO_CHAVE falta ou e curta", async () => {
    for (const chave of [undefined, "curta", "x".repeat(31)]) {
      const sem = montarAmbiente(usuariosDe(ambiente), { SESSAO_CHAVE: chave });
      const resposta = await login(sem, "ney", SENHA_NEY);
      expect(resposta.status).toBe(500);
      expect(await resposta.json()).toEqual({
        erro: "erro_interno",
        mensagem: "Erro interno. Tente de novo em instantes.",
      });
    }
    expect(CHAVE.length).toBeGreaterThanOrEqual(32);
  });

  it("falha fechado com 500 quando USUARIOS e invalido", async () => {
    for (const bruto of [undefined, "nao-json", "{}", JSON.stringify([{ usuario: "ney" }])]) {
      const sem = montarAmbiente([], { USUARIOS: bruto });
      expect((await login(sem, "ney", SENHA_NEY)).status).toBe(500);
    }
  });

  it("falha fechado com 500 sem pilha quando o Durable Object esta indisponivel", async () => {
    const quebrado = {
      ...ambiente,
      ARMAZENAMENTO: {
        idFromName: () => {
          throw new Error("armazenamento indisponivel com detalhe secreto");
        },
        get: () => {
          throw new Error("armazenamento indisponivel com detalhe secreto");
        },
      },
    } as unknown as Ambiente;
    const resposta = await login(quebrado, "ney", SENHA_NEY);
    const texto = await resposta.text();
    expect(resposta.status).toBe(500);
    expect(resposta.headers.get("Set-Cookie")).toBeNull();
    expect(texto).not.toContain("secreta");
    expect(texto).not.toContain("detalhe");
    expect(JSON.parse(texto)).toEqual({
      erro: "erro_interno",
      mensagem: "Erro interno. Tente de novo em instantes.",
    });
  });

  it("calcula PBKDF2-SHA256 com 100000 iteracoes e sal de 16 bytes", async () => {
    const espiao = vi.spyOn(crypto.subtle, "deriveBits");
    await login(ambiente, "ney", SENHA_NEY);
    const parametros = espiao.mock.calls[0]?.[0] as SubtleCryptoDeriveKeyAlgorithm;
    expect(parametros.name).toBe("PBKDF2");
    expect(parametros.iterations).toBe(100000);
    expect(parametros.hash).toBe("SHA-256");
    expect((parametros.salt as Uint8Array).length).toBe(16);
  });

  it("nao expoe o armazenamento por rota publica nem por fetch", async () => {
    const direto = await chamar(ambiente, pedido("/api/armazenamento"));
    expect(direto.status).toBe(404);
    expect("fetch" in Armazenamento.prototype).toBe(false);
    expect("alarm" in Armazenamento.prototype).toBe(false);
  });
});
