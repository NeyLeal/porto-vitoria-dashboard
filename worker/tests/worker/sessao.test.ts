import { reset } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import { paraBase64Url, textoParaBytes } from "../../src/codificacao.ts";
import {
  CHAVE,
  ORIGEM,
  SENHA_ANA,
  SENHA_NEY,
  chamar,
  comCookie,
  cookieAssinado,
  entrar,
  montarAmbiente,
  montarUsuarios,
  pedido,
} from "./apoio.ts";
import type { UsuarioArmazenado } from "../../src/usuarios.ts";

let usuarios: UsuarioArmazenado[];
let ambiente: Ambiente;
const INICIO = new Date("2026-12-10T12:00:00-03:00");
const ROTAS_AUTENTICADAS = ["/api/sessao", "/api/acessos", "/api/agora"];

beforeAll(async () => {
  usuarios = await montarUsuarios();
  ambiente = montarAmbiente(usuarios);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

function ler(caminho: string, cookie?: string): Promise<Response> {
  return chamar(ambiente, pedido(caminho, { cabecalhos: cookie === undefined ? {} : comCookie(cookie) }));
}

describe("sessao", () => {
  it("devolve usuario, admin e expiracao de 12 horas em /api/sessao", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    const cookie = await entrar(ambiente, "NEY", SENHA_NEY);
    const resposta = await ler("/api/sessao", cookie);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({
      usuario: "ney",
      admin: true,
      expira_em: "2026-12-11T00:00:00-03:00",
    });
  });

  it("marca usuario comum como nao admin", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const corpo = await (await ler("/api/sessao", cookie)).json<{ admin: boolean }>();
    expect(corpo.admin).toBe(false);
  });

  it.each(ROTAS_AUTENTICADAS)("exige sessao em %s", async (rota) => {
    const resposta = await ler(rota);
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({
      erro: "sem_sessao",
      mensagem: "Sua sessão expirou. Entre de novo.",
    });
  });

  it.each(ROTAS_AUTENTICADAS)("recusa cookie adulterado em %s", async (rota) => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const [carga, assinatura] = cookie.slice("sessao=".length).split(".") as [string, string];
    const trocada = `${assinatura.slice(0, -2)}${assinatura.endsWith("AA") ? "BB" : "AA"}`;
    expect((await ler(rota, `sessao=${carga}.${trocada}`)).status).toBe(401);
  });

  it("recusa carga alterada com a assinatura original", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const [carga, assinatura] = cookie.slice("sessao=".length).split(".") as [string, string];
    const alterada = JSON.parse(atob(carga.replaceAll("-", "+").replaceAll("_", "/") + "==")) as {
      u: string;
      i: string;
      e: number;
    };
    const falsa = paraBase64Url(textoParaBytes(JSON.stringify({ ...alterada, u: "ney", e: alterada.e + 1000 })));
    expect((await ler("/api/acessos", `sessao=${falsa}.${assinatura}`)).status).toBe(401);
  });

  it.each([
    ["sem ponto", "abcdef"],
    ["vazio", ""],
    ["so ponto", "."],
    ["tres partes", "a.b.c"],
    ["caracteres invalidos", "ab+/.cd=="],
    ["assinatura curta", "eyJ1IjoibmV5In0.AAAA"],
  ])("recusa cookie com formato invalido: %s", async (_nome, valor) => {
    expect((await ler("/api/sessao", `sessao=${valor}`)).status).toBe(401);
  });

  it("recusa carga de outro formato assinada com a chave certa", async () => {
    const chave = await crypto.subtle.importKey(
      "raw",
      textoParaBytes(CHAVE),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    for (const conteudo of ['{"u":"ney"}', "[]", '"texto"', '{"u":1,"i":"x","e":9999999999}']) {
      const carga = paraBase64Url(textoParaBytes(conteudo));
      const assinatura = await crypto.subtle.sign("HMAC", chave, textoParaBytes(carga));
      const cookie = `sessao=${carga}.${paraBase64Url(new Uint8Array(assinatura))}`;
      expect((await ler("/api/sessao", cookie)).status).toBe(401);
    }
  });

  it("recusa cookie assinado com outra chave", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const outra = montarAmbiente(usuarios, { SESSAO_CHAVE: "outra-chave-de-teste-com-mais-de-32-bytes" });
    const resposta = await chamar(outra, pedido("/api/sessao", { cabecalhos: comCookie(cookie) }));
    expect(resposta.status).toBe(401);
  });

  it("recusa cookie repetido", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect((await ler("/api/sessao", `${cookie}; ${cookie}`)).status).toBe(401);
  });

  it.each(ROTAS_AUTENTICADAS)("recusa cookie vencido apos 12 horas em %s", async (rota) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    vi.setSystemTime(new Date(INICIO.getTime() + 12 * 3600000 - 1000));
    expect((await ler(rota, cookie)).status).not.toBe(401);
    vi.setSystemTime(new Date(INICIO.getTime() + 12 * 3600000 + 1000));
    expect((await ler(rota, cookie)).status).toBe(401);
  });

  it("recusa cookie com expiracao alem de 12 horas mesmo assinado", async () => {
    const cookie = await cookieAssinado("ney", Date.now() + 13 * 3600000);
    expect((await ler("/api/sessao", cookie)).status).toBe(401);
  });

  it.each(ROTAS_AUTENTICADAS)("recusa cookie revogado no logout em %s", async (rota) => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect((await ler(rota, cookie)).status).not.toBe(401);
    const saida = await chamar(
      ambiente,
      pedido("/api/logout", { metodo: "POST", cabecalhos: comCookie(cookie) }),
    );
    expect(saida.status).toBe(204);
    expect(saida.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect((await ler(rota, cookie)).status).toBe(401);
  });

  it("aceita logout sem sessao e apaga o cookie", async () => {
    const resposta = await chamar(ambiente, pedido("/api/logout", { metodo: "POST" }));
    expect(resposta.status).toBe(204);
    expect(resposta.headers.get("Set-Cookie")).toMatch(/^sessao=; Max-Age=0; /);
  });

  it("nao autentica nenhuma rota quando SESSAO_CHAVE falta ou e curta", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    for (const chave of [undefined, "curta"]) {
      const sem = montarAmbiente(usuarios, { SESSAO_CHAVE: chave });
      for (const rota of ROTAS_AUTENTICADAS) {
        const resposta = await chamar(sem, pedido(rota, { cabecalhos: comCookie(cookie) }));
        expect(resposta.status).toBe(401);
      }
    }
  });

  it("nega acesso de usuario removido sem esperar 12 horas", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    expect((await ler("/api/sessao", cookie)).status).toBe(200);
    const semAna = montarAmbiente(usuarios.filter((item) => item.usuario !== "ana"));
    const resposta = await chamar(semAna, pedido("/api/sessao", { cabecalhos: comCookie(cookie) }));
    expect(resposta.status).toBe(401);
  });

  it("rebaixa admin pela lista de usuarios e nao pelo cookie", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect((await ler("/api/acessos", cookie)).status).toBe(200);
    const rebaixado = montarAmbiente(
      usuarios.map((item) => (item.usuario === "ney" ? { ...item, admin: false } : item)),
    );
    const resposta = await chamar(rebaixado, pedido("/api/acessos", { cabecalhos: comCookie(cookie) }));
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual({ erro: "proibido", mensagem: "Acesso restrito." });
  });

  it("responde 500 sem autenticar quando USUARIOS esta invalido com cookie valido", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const quebrado = montarAmbiente(usuarios, { USUARIOS: "[{" });
    for (const rota of ROTAS_AUTENTICADAS) {
      const resposta = await chamar(quebrado, pedido(rota, { cabecalhos: comCookie(cookie) }));
      expect(resposta.status).toBe(500);
    }
  });

  it("responde 503 sem_dados em /api/agora para quem tem sessao", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const resposta = await ler("/api/agora", cookie);
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({
      erro: "sem_dados",
      mensagem: "Ainda não há dados. Tente em alguns minutos.",
      motivo: null,
      falhas_seguidas: 0,
      ultima_execucao: null,
    });
  });

  it("usa a origem fixa em POST de logout", async () => {
    const resposta = await chamar(
      ambiente,
      pedido("/api/logout", { metodo: "POST", cabecalhos: { Origin: `${ORIGEM}.falso.exemplo` } }),
    );
    expect(resposta.status).toBe(403);
  });
});
