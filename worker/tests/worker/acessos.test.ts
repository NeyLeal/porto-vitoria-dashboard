import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Ambiente, MetaAcesso } from "../../src/ambiente.ts";
import type { Armazenamento } from "../../src/armazenamento.ts";
import {
  SENHA_ANA,
  SENHA_NEY,
  chamar,
  comCookie,
  entrar,
  login,
  montarAmbiente,
  montarUsuarios,
  pedido,
  usuariosDe,
} from "./apoio.ts";

interface Acesso {
  em: string;
  usuario: string;
  resultado: string;
  ip: string | null;
  navegador: string | null;
}

let ambiente: Ambiente;
const INICIO = new Date("2026-12-10T12:00:00-03:00");
const DIA = 86400000;

function armazenamento(): DurableObjectStub<Armazenamento> {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName("porto"));
}

async function contar(tabela: string): Promise<number> {
  return runInDurableObject(armazenamento(), (_instancia, estado) => {
    const linhas = estado.storage.sql.exec<{ total: number }>(`SELECT COUNT(*) AS total FROM ${tabela}`).toArray();
    return linhas[0]?.total ?? 0;
  });
}

async function listar(cookie: string, consulta = ""): Promise<Acesso[]> {
  const resposta = await chamar(
    ambiente,
    pedido(`/api/acessos${consulta}`, { cabecalhos: comCookie(cookie) }),
  );
  expect(resposta.status).toBe(200);
  return (await resposta.json<{ acessos: Acesso[] }>()).acessos;
}

beforeAll(async () => {
  ambiente = montarAmbiente(await montarUsuarios());
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("log de acesso", () => {
  it("permite so ao admin: admin 200, usuario comum 403 e sem sessao 401", async () => {
    const admin = await entrar(ambiente, "ney", SENHA_NEY);
    const comum = await entrar(ambiente, "ana", SENHA_ANA);
    expect((await chamar(ambiente, pedido("/api/acessos", { cabecalhos: comCookie(admin) }))).status).toBe(200);
    const proibida = await chamar(ambiente, pedido("/api/acessos", { cabecalhos: comCookie(comum) }));
    expect(proibida.status).toBe(403);
    expect(await proibida.json()).toEqual({ erro: "proibido", mensagem: "Acesso restrito." });
    expect((await chamar(ambiente, pedido("/api/acessos"))).status).toBe(401);
  });

  it("registra entrou, falhou, bloqueado e saiu com ip e navegador, do mais novo ao mais antigo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    const meta = { "CF-Connecting-IP": "200.1.2.3", "User-Agent": "Navegador/1.0" };
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    vi.setSystemTime(new Date(INICIO.getTime() + 60000));
    for (let i = 0; i < 5; i += 1) {
      await login(ambiente, "ana", "senha-errada-123", meta);
    }
    vi.setSystemTime(new Date(INICIO.getTime() + 120000));
    await login(ambiente, "ana", SENHA_ANA, meta);
    vi.setSystemTime(new Date(INICIO.getTime() + 180000));
    await chamar(
      ambiente,
      pedido("/api/logout", { metodo: "POST", cabecalhos: { ...comCookie(cookie), ...meta } }),
    );
    const novo = await entrar(ambiente, "ney", SENHA_NEY);
    const acessos = await listar(novo);
    expect(acessos.map((linha) => linha.resultado)).toEqual([
      "entrou",
      "saiu",
      "bloqueado",
      "falhou",
      "falhou",
      "falhou",
      "falhou",
      "falhou",
      "entrou",
    ]);
    expect(acessos[1]).toEqual({
      em: "2026-12-10T12:03:00-03:00",
      usuario: "ney",
      resultado: "saiu",
      ip: "200.1.2.3",
      navegador: "Navegador/1.0",
    });
    expect(acessos[8]?.ip).toBeNull();
  });

  it("filtra por dias, usa 7 como padrao e ignora registros mais antigos", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(INICIO.getTime() - 10 * DIA));
    await login(ambiente, "ney", "senha-errada-123");
    vi.setSystemTime(new Date(INICIO.getTime() - 2 * DIA));
    await login(ambiente, "ney", "senha-errada-123");
    vi.setSystemTime(INICIO);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect(await listar(cookie)).toHaveLength(2);
    expect(await listar(cookie, "?dias=1")).toHaveLength(1);
    expect(await listar(cookie, "?dias=30")).toHaveLength(3);
    expect(await listar(cookie, "?dias=90")).toHaveLength(3);
  });

  it.each(["0", "91", "-1", "7.5", "abc", "", "07", "1e1", " 7", "7%20"])(
    "recusa dias=%s com 400",
    async (valor) => {
      const cookie = await entrar(ambiente, "ney", SENHA_NEY);
      const resposta = await chamar(
        ambiente,
        pedido(`/api/acessos?dias=${valor}`, { cabecalhos: comCookie(cookie) }),
      );
      expect(resposta.status).toBe(400);
      expect((await resposta.json<{ erro: string }>()).erro).toBe("entrada_invalida");
    },
  );

  it("recusa dias repetido com 400", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const resposta = await chamar(
      ambiente,
      pedido("/api/acessos?dias=7&dias=8", { cabecalhos: comCookie(cookie) }),
    );
    expect(resposta.status).toBe(400);
  });

  it("devolve no maximo 1000 linhas", async () => {
    await runInDurableObject(armazenamento(), (_instancia, estado) => {
      const agora = Date.now();
      for (let i = 0; i < 1100; i += 1) {
        estado.storage.sql.exec(
          "INSERT INTO acessos (em, usuario, resultado, ip, navegador) VALUES (?, ?, ?, ?, ?)",
          agora - i * 1000,
          "x",
          "falhou",
          null,
          null,
        );
      }
    });
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect(await listar(cookie, "?dias=1")).toHaveLength(1000);
  });

  it("apaga registros com mais de 90 dias", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    await login(ambiente, "ney", "senha-errada-123");
    expect(await contar("acessos")).toBe(1);
    vi.setSystemTime(new Date(INICIO.getTime() + 89 * DIA));
    await login(ambiente, "ana", "senha-errada-123");
    expect(await contar("acessos")).toBe(2);
    vi.setSystemTime(new Date(INICIO.getTime() + 91 * DIA));
    await login(ambiente, "ana", "senha-errada-123");
    expect(await contar("acessos")).toBe(2);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    expect(await listar(cookie, "?dias=90")).toHaveLength(3);
  });

  it("apaga tentativas e sessoes revogadas vencidas", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    for (let i = 0; i < 30; i += 1) {
      await login(ambiente, `nome-aleatorio-${String(i)}`, "senha-errada-123");
    }
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    await chamar(ambiente, pedido("/api/logout", { metodo: "POST", cabecalhos: comCookie(cookie) }));
    expect(await contar("tentativas")).toBe(30);
    expect(await contar("revogadas")).toBe(1);
    vi.setSystemTime(new Date(INICIO.getTime() + 16 * 60000));
    await login(ambiente, "ana", "senha-errada-123");
    expect(await contar("tentativas")).toBe(1);
    vi.setSystemTime(new Date(INICIO.getTime() + 13 * 3600000));
    await login(ambiente, "ana", SENHA_ANA);
    expect(await contar("revogadas")).toBe(0);
    expect(await contar("tentativas")).toBe(0);
  });

  it("trunca usuario em 64 e navegador em 256 e remove caracteres de controle", async () => {
    const meta: MetaAcesso = {
      ip: "10.0.0.1",
      navegador: `Agente\r\nInjetado ${"a".repeat(400)}`,
    };
    await runInDurableObject(armazenamento(), (instancia) => {
      instancia.concluir("x", false, `${"u".repeat(100)}\nfim`, meta);
    });
    const linha = await runInDurableObject(armazenamento(), (_instancia, estado) =>
      estado.storage.sql
        .exec<{ usuario: string; navegador: string }>("SELECT usuario, navegador FROM acessos")
        .toArray()[0],
    );
    expect(linha?.usuario).toBe("u".repeat(64));
    expect(linha?.navegador).not.toMatch(/[\r\n]/);
    expect(linha?.navegador.length).toBe(256);
    expect(linha?.navegador.startsWith("AgenteInjetado ")).toBe(true);
  });

  it("registra o User-Agent de uma requisicao sem quebras de linha", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    await login(ambiente, "ana", "senha-errada-123", { "User-Agent": "Agente\tcom\u0007controle" });
    const acessos = await listar(cookie);
    expect(acessos[0]?.navegador).toBe("Agentecomcontrole");
  });

  it("usa so CF-Connecting-IP e ignora X-Forwarded-For e X-Real-IP", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    await login(ambiente, "ana", "senha-errada-123", {
      "X-Forwarded-For": "1.1.1.1",
      "X-Real-IP": "2.2.2.2",
    });
    await login(ambiente, "ana", "senha-errada-123", {
      "X-Forwarded-For": "1.1.1.1",
      "CF-Connecting-IP": "9.9.9.9",
    });
    const acessos = await listar(cookie);
    expect(acessos[0]?.ip).toBe("9.9.9.9");
    expect(acessos[1]?.ip).toBeNull();
  });

  it("trata usuario com SQL como texto comum", async () => {
    const malicioso = "x'); DROP TABLE acessos;--";
    await login(ambiente, malicioso, "senha-errada-123");
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const acessos = await listar(cookie);
    expect(acessos.some((linha) => linha.usuario === malicioso)).toBe(true);
    expect(await contar("acessos")).toBe(2);
  });

  it("nunca grava nem devolve senha, hash, cookie ou segredo", async () => {
    const marcadora = "SENHA-MARCADORA-9f3a77c1";
    const respostas: Response[] = [];
    respostas.push(await login(ambiente, "ney", marcadora));
    respostas.push(await login(ambiente, "fantasma", marcadora));
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    respostas.push(await chamar(ambiente, pedido("/api/acessos", { cabecalhos: comCookie(cookie) })));
    respostas.push(
      await chamar(ambiente, pedido("/api/login", { corpo: `{"usuario":"ney","senha":"${marcadora}` })),
    );
    for (const resposta of respostas) {
      expect(await resposta.text()).not.toContain(marcadora);
    }
    const tudo = await runInDurableObject(armazenamento(), (_instancia, estado) => {
      const linhas: unknown[] = [];
      for (const tabela of ["acessos", "tentativas", "revogadas"]) {
        linhas.push(...estado.storage.sql.exec(`SELECT * FROM ${tabela}`).toArray());
      }
      return JSON.stringify(linhas);
    });
    expect(tudo).not.toContain(marcadora);
    expect(tudo).not.toContain(SENHA_NEY);
    expect(tudo).not.toContain(cookie.slice("sessao=".length));
    expect(tudo).not.toContain(usuariosDe(ambiente)[0]?.hash);
  });

  it("nao usa console durante login e erros", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map((nivel) =>
      vi.spyOn(console, nivel),
    );
    await login(ambiente, "ney", "senha-errada-123");
    await login(montarAmbiente([], { USUARIOS: "invalido" }), "ney", SENHA_NEY);
    for (const espiao of espioes) {
      expect(espiao).not.toHaveBeenCalled();
    }
  });
});
