import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import type { Armazenamento } from "../../src/armazenamento.ts";
import { formatarData } from "../../src/http.ts";
import { CAMPOS_POR_EVENTO } from "../../src/registro.ts";
import {
  SENHA_ANA,
  SENHA_NEY,
  chamar,
  comCookie,
  entrar,
  montarAmbiente,
  montarUsuarios,
  pedido,
} from "./apoio.ts";

const TOKEN = "token-de-teste-da-fila-com-mais-de-32-caracteres";
const INICIO = new Date("2026-12-11T10:00:00-03:00").getTime();
const MINUTO = 60000;

let ambiente: Ambiente;
let logs: string[];

function armazenamento(): DurableObjectStub<Armazenamento> {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName("porto"));
}

function carga(sobrescritas: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    operacao: "embarque",
    mercadoria: "BOBINAS",
    embalagem: null,
    quantidade: 12000,
    unidade: "t",
    ...sobrescritas,
  };
}

function navio(sobrescritas: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    navio: "MAR DO NORTE",
    situacao: "na_barra",
    chegada_barra: "2026-12-10T22:00:00-03:00",
    eta: null,
    agencia: "AGENCIA EXEMPLO",
    operador: "OPERADOR EXEMPLO",
    terminal: "Praia Mole",
    berco: null,
    bandeira: "Panama",
    comprimento_m: 199,
    calado_chegada: "10,5",
    duv: "584402026",
    programacao: "2026058440",
    cargas: [carga()],
    ...sobrescritas,
  };
}

function remessa(sobrescritas: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    versao: 1,
    gerado_em: formatarData(Date.now()),
    fontes: { barra: "ok", esperados: "ok", lineup: "falhou" },
    navios: [navio(), navio({ navio: "OUTRO", situacao: "esperado", duv: "1", eta: "2026-12-12T10:00:00-03:00" })],
    ...sobrescritas,
  };
}

function enviar(corpo: unknown, opcoes: { cabecalhos?: Record<string, string>; token?: string | null } = {}): Promise<Response> {
  const cabecalhos: Record<string, string> = { ...opcoes.cabecalhos };
  if (opcoes.token !== null && cabecalhos["Authorization"] === undefined) {
    cabecalhos["Authorization"] = `Bearer ${opcoes.token ?? TOKEN}`;
  }
  return chamar(ambiente, pedido("/api/interno/fila", { corpo, cabecalhos, origem: null }));
}

function enviarBruto(corpo: string, cabecalhos?: Record<string, string>): Promise<Response> {
  return enviar(corpo, { cabecalhos });
}

async function linhasGuardadas(): Promise<number> {
  return runInDurableObject(armazenamento(), (_instancia, estado) =>
    estado.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM fila_vports").one().n,
  );
}

async function lerFila(cookie: string, consulta = ""): Promise<Response> {
  return chamar(ambiente, pedido(`/api/fila${consulta}`, { cabecalhos: comCookie(cookie) }));
}

function fluxo(tamanho: number, lidos: { puxou: boolean }): ReadableStream<Uint8Array> {
  let restante = tamanho;
  return new ReadableStream<Uint8Array>(
    {
      pull(controle) {
        lidos.puxou = true;
        if (restante <= 0) {
          controle.close();
          return;
        }
        const pedaco = Math.min(restante, 65536);
        restante -= pedaco;
        controle.enqueue(new Uint8Array(pedaco).fill(32));
      },
    },
    { highWaterMark: 0 },
  );
}

beforeAll(async () => {
  ambiente = montarAmbiente(await montarUsuarios(), { FILA_TOKEN: TOKEN });
});

beforeEach(() => {
  logs = [];
  const guardar = (...partes: unknown[]): void => {
    logs.push(partes.map(String).join(" "));
  };
  vi.spyOn(console, "log").mockImplementation(guardar);
  vi.spyOn(console, "error").mockImplementation(guardar);
  vi.spyOn(console, "warn").mockImplementation(guardar);
  vi.spyOn(console, "info").mockImplementation(guardar);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

describe("POST /api/interno/fila: autorizacao", () => {
  it("sem cabecalho Authorization responde 401 sem_autorizacao e nao grava", async () => {
    const resposta = await enviar(remessa(), { token: null });
    expect(resposta.status).toBe(401);
    expect((await resposta.json<{ erro: string }>()).erro).toBe("sem_autorizacao");
    expect(await linhasGuardadas()).toBe(0);
  });

  it.each([
    ["token errado", "Bearer token-errado-token-errado-token-errado"],
    ["token de tamanho diferente", "Bearer curto"],
    ["bearer em minusculas", `bearer ${TOKEN}`],
    ["espaco extra antes do token", `Bearer  ${TOKEN}`],
    ["esquema Basic", `Basic ${TOKEN}`],
    ["token sem esquema", TOKEN],
    ["token com prefixo", `Bearer x${TOKEN}`],
    ["token com sufixo", `Bearer ${TOKEN}x`],
  ])("%s responde 401 igual ao pedido sem token", async (_nome, cabecalho) => {
    const resposta = await enviar(remessa(), { cabecalhos: { Authorization: cabecalho } });
    const semToken = await enviar(remessa(), { token: null });
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual(await semToken.json());
    expect(await linhasGuardadas()).toBe(0);
  });

  it("aceita o token exato", async () => {
    expect((await enviar(remessa())).status).toBe(204);
  });

  it.each([
    ["ausente", undefined],
    ["vazio", ""],
    ["com 31 caracteres", "a".repeat(31)],
  ])("FILA_TOKEN %s no Worker recusa toda remessa e registra aviso sem valor", async (_nome, valor) => {
    const semSegredo = montarAmbiente(await montarUsuarios(), { FILA_TOKEN: valor });
    const bearer = valor === undefined || valor === "" ? "Bearer " : `Bearer ${valor}`;
    const resposta = await chamar(
      semSegredo,
      pedido("/api/interno/fila", { corpo: remessa(), cabecalhos: { Authorization: bearer }, origem: null }),
    );
    expect(resposta.status).toBe(401);
    const avisos = logs.filter((linha) => linha.includes('"evento":"aviso"'));
    expect(avisos).toHaveLength(1);
    expect(JSON.parse(avisos[0] ?? "{}")).toMatchObject({ tipo: "fila_sem_token" });
    if (valor) {
      expect(logs.join("\n")).not.toContain(valor);
    }
    expect(await linhasGuardadas()).toBe(0);
  });

  it("token errado com corpo de 2 MB responde 401 sem ler o corpo", async () => {
    const lidos = { puxou: false };
    const requisicao = new Request("https://porto.painelportovix.workers.dev/api/interno/fila", {
      method: "POST",
      headers: { Authorization: "Bearer errado-errado-errado-errado-errado-errado" },
      body: fluxo(2 * 1024 * 1024, lidos),
      duplex: "half",
    } as RequestInit);
    const resposta = await chamar(ambiente, requisicao);
    expect(resposta.status).toBe(401);
    expect(lidos.puxou).toBe(false);
    expect(requisicao.bodyUsed).toBe(false);
    expect(await linhasGuardadas()).toBe(0);
  });

  it("ignora o Origin: aceita qualquer Origin e nao exige o cabecalho", async () => {
    const semOrigem = await chamar(
      ambiente,
      pedido("/api/interno/fila", { corpo: remessa(), cabecalhos: { Authorization: `Bearer ${TOKEN}` }, origem: null }),
    );
    const outraOrigem = await chamar(
      ambiente,
      pedido("/api/interno/fila", {
        corpo: remessa(),
        cabecalhos: { Authorization: `Bearer ${TOKEN}`, Origin: "https://outro.exemplo" },
      }),
    );
    expect(semOrigem.status).toBe(204);
    expect(outraOrigem.status).toBe(204);
  });

  it("nao abre excecao de Origin para as demais rotas nao-GET", async () => {
    const logout = await chamar(ambiente, pedido("/api/logout", { metodo: "POST", origem: null }));
    expect(logout.status).toBe(403);
    expect((await logout.json<{ erro: string }>()).erro).toBe("origem_invalida");
    const login = await chamar(
      ambiente,
      pedido("/api/login", {
        corpo: { usuario: "ney", senha: SENHA_NEY },
        cabecalhos: { Authorization: `Bearer ${TOKEN}` },
        origem: "https://outro.exemplo",
      }),
    );
    expect(login.status).toBe(403);
  });

  it("so existe a rota exata: caminhos parecidos dao 404", async () => {
    for (const caminho of ["/api/interno/fila/", "/api/interno/outra", "/api/interno", "/api/interno/fila/x"]) {
      const resposta = await chamar(
        ambiente,
        pedido(caminho, { metodo: "POST", corpo: remessa(), cabecalhos: { Authorization: `Bearer ${TOKEN}` }, origem: null }),
      );
      expect(resposta.status).toBe(404);
    }
  });

  it("metodo diferente de POST responde 405 com Allow", async () => {
    for (const metodo of ["GET", "PUT", "DELETE"]) {
      const resposta = await chamar(
        ambiente,
        pedido("/api/interno/fila", { metodo, cabecalhos: { Authorization: `Bearer ${TOKEN}` }, origem: null }),
      );
      expect(resposta.status).toBe(405);
      expect(resposta.headers.get("Allow")).toBe("POST");
    }
  });

  it("nao usa cookie de sessao: cookie valido sem token continua 401", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const resposta = await enviar(remessa(), { token: null, cabecalhos: comCookie(cookie) });
    expect(resposta.status).toBe(401);
  });
});

describe("POST /api/interno/fila: tamanho e formato", () => {
  it("corpo acima de 1 MB anunciado no Content-Length responde 413", async () => {
    const resposta = await enviarBruto(" ".repeat(1048577), { "Content-Length": "1048577" });
    expect(resposta.status).toBe(413);
    expect(await linhasGuardadas()).toBe(0);
  });

  it("corpo acima de 1 MB lido em fluxo sem Content-Length responde 413", async () => {
    const lidos = { puxou: false };
    const requisicao = new Request("https://porto.painelportovix.workers.dev/api/interno/fila", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: fluxo(1048577, lidos),
      duplex: "half",
    } as RequestInit);
    const resposta = await chamar(ambiente, requisicao);
    expect(resposta.status).toBe(413);
  });

  it("aceita corpo no limite de 1 MB com espacos", async () => {
    const base = JSON.stringify(remessa());
    const corpo = base + " ".repeat(1048576 - base.length);
    expect((await enviarBruto(corpo)).status).toBe(204);
  });

  it.each([
    ["JSON invalido", "{nao e json"],
    ["corpo vazio", ""],
    ["lista", "[]"],
    ["nulo", "null"],
    ["numero", "1"],
  ])("%s responde 400 entrada_invalida", async (_nome, corpo) => {
    const resposta = await enviarBruto(corpo);
    expect(resposta.status).toBe(400);
    expect((await resposta.json<{ erro: string }>()).erro).toBe("entrada_invalida");
  });

  const longo = "a".repeat(201);
  const invalidos: [string, Record<string, unknown>][] = [
    ["chave extra na raiz", remessa({ extra: 1 })],
    ["chave faltando na raiz", (() => { const resto = remessa(); delete resto["navios"]; return resto; })()],
    ["versao 2", remessa({ versao: 2 })],
    ["versao como texto", remessa({ versao: "1" })],
    ["fontes com chave extra", remessa({ fontes: { barra: "ok", esperados: "ok", lineup: "ok", outra: "ok" } })],
    ["fontes sem lineup", remessa({ fontes: { barra: "ok", esperados: "ok" } })],
    ["fonte com valor fora da lista", remessa({ fontes: { barra: "ok", esperados: "ok", lineup: "quebrada" } })],
    ["navios nao e lista", remessa({ navios: {} })],
    ["navio com chave extra", remessa({ navios: [navio({ extra: "x" })] })],
    ["navio com __proto__", remessa({ navios: [JSON.parse(`${JSON.stringify(navio()).slice(0, -1)},"__proto__":{"a":1}}`)] })],
    ["navio com constructor", remessa({ navios: [navio({ constructor: "x" })] })],
    ["carga com __proto__", remessa({ navios: [navio({ cargas: [JSON.parse(`${JSON.stringify(carga()).slice(0, -1)},"__proto__":{}}`)] })] })],
    ["carga com chave extra", remessa({ navios: [navio({ cargas: [carga({ extra: 1 })] })] })],
    ["navio nulo", remessa({ navios: [null] })],
    ["situacao atracado", remessa({ navios: [navio({ situacao: "atracado" })] })],
    ["situacao nula", remessa({ navios: [navio({ situacao: null })] })],
    ["operacao fora da lista", remessa({ navios: [navio({ cargas: [carga({ operacao: "outra" })] })] })],
    ["texto com 201 caracteres", remessa({ navios: [navio({ navio: longo })] })],
    ["texto com U+202E", remessa({ navios: [navio({ navio: "ABC‮DEF" })] })],
    ["texto com NUL", remessa({ navios: [navio({ agencia: "A\u0000B" })] })],
    ["texto com quebra de linha", remessa({ navios: [navio({ operador: "A\nB" })] })],
    ["texto com marca invisivel", remessa({ navios: [navio({ terminal: "A​B" })] })],
    ["texto que e numero", remessa({ navios: [navio({ bandeira: 5 })] })],
    ["texto que e objeto", remessa({ navios: [navio({ bandeira: {} })] })],
    ["comprimento negativo", remessa({ navios: [navio({ comprimento_m: -1 })] })],
    ["comprimento acima de 500", remessa({ navios: [navio({ comprimento_m: 501 })] })],
    ["comprimento como texto", remessa({ navios: [navio({ comprimento_m: "199" })] })],
    ["quantidade negativa", remessa({ navios: [navio({ cargas: [carga({ quantidade: -1 })] })] })],
    ["quantidade acima de 1e9", remessa({ navios: [navio({ cargas: [carga({ quantidade: 1000000001 })] })] })],
    ["data sem fuso", remessa({ navios: [navio({ chegada_barra: "2026-12-10T22:00:00" })] })],
    ["data so com dia", remessa({ navios: [navio({ eta: "2026-12-10" })] })],
    ["data impossivel", remessa({ navios: [navio({ eta: "2026-13-45T25:61:61-03:00" })] })],
    ["data como numero", remessa({ navios: [navio({ eta: 1765432100 })] })],
    ["gerado_em sem fuso", remessa({ gerado_em: "2026-12-11T10:00:00" })],
    ["gerado_em nulo", remessa({ gerado_em: null })],
    ["501 navios", remessa({ navios: Array.from({ length: 501 }, () => navio()) })],
    ["21 cargas", remessa({ navios: [navio({ cargas: Array.from({ length: 21 }, () => carga()) })] })],
  ];

  it.each(invalidos)("%s responde 400 sem dizer qual campo falhou", async (_nome, corpo) => {
    const resposta = await enviar(corpo);
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({ erro: "entrada_invalida", mensagem: "Informe usuário e senha." });
    expect(await linhasGuardadas()).toBe(0);
  });

  it("numero 1e400 vira infinito no JSON e e recusado", async () => {
    const corpo = JSON.stringify(remessa()).replace('"comprimento_m":199', '"comprimento_m":1e400');
    expect((await enviarBruto(corpo)).status).toBe(400);
  });

  it("NaN escrito como texto de numero e recusado", async () => {
    const corpo = JSON.stringify(remessa()).replace('"comprimento_m":199', '"comprimento_m":NaN');
    expect((await enviarBruto(corpo)).status).toBe(400);
  });

  it("aceita 500 navios com textos de 200 caracteres e campos nulos", async () => {
    const navios = Array.from({ length: 500 }, (_, i) =>
      navio({ navio: "N".repeat(200), duv: String(i), cargas: [], comprimento_m: null, chegada_barra: null }),
    );
    expect((await enviar(remessa({ navios }))).status).toBe(204);
  });

  it("aceita um navio com 20 cargas e operacao nula", async () => {
    const cargas = Array.from({ length: 20 }, () => carga({ quantidade: null, operacao: null }));
    expect((await enviar(remessa({ navios: [navio({ cargas })] }))).status).toBe(204);
  });

  it("aceita fuso Z e fracao de segundos", async () => {
    const corpo = remessa({ navios: [navio({ eta: "2026-12-12T13:00:00.123Z" })] });
    expect((await enviar(corpo)).status).toBe(204);
  });

  it("erros 400, 401 e 413 trazem so o codigo do contrato", async () => {
    const quatrocentos = await (await enviarBruto("{")).json();
    const quatrocentosEUm = await (await enviar(remessa(), { token: "x" })).json();
    const quatrocentosETrezentos = await (await enviarBruto(" ".repeat(10), { "Content-Length": "2000000" })).json();
    for (const corpo of [quatrocentos, quatrocentosEUm, quatrocentosETrezentos] as Record<string, unknown>[]) {
      expect(Object.keys(corpo).sort()).toEqual(["erro", "mensagem"]);
    }
    expect((quatrocentosEUm as { erro: string }).erro).toBe("sem_autorizacao");
  });
});

describe("POST /api/interno/fila: gravacao", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
  });

  it("204 sem corpo e grava uma unica linha com gerado_em e recebido_em", async () => {
    const resposta = await enviar(remessa());
    expect(resposta.status).toBe(204);
    expect(await resposta.text()).toBe("");
    const linha = await runInDurableObject(armazenamento(), (_instancia, estado) =>
      estado.storage.sql
        .exec<{ gerado_texto: string; gerado_em: number; recebido_em: number }>("SELECT gerado_texto, gerado_em, recebido_em FROM fila_vports")
        .toArray(),
    );
    expect(linha).toEqual([{ gerado_texto: formatarData(INICIO), gerado_em: INICIO, recebido_em: INICIO }]);
  });

  it("segunda remessa mais nova substitui e continua uma linha", async () => {
    await enviar(remessa({ navios: [navio({ navio: "PRIMEIRO" })] }));
    vi.setSystemTime(INICIO + 5 * MINUTO);
    await enviar(remessa({ navios: [navio({ navio: "SEGUNDO" })] }));
    expect(await linhasGuardadas()).toBe(1);
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const corpo = await (await lerFila(cookie)).json<{ navios: { navio: string }[] }>();
    expect(corpo.navios.map((n) => n.navio)).toEqual(["SEGUNDO"]);
  });

  it("remessa com gerado_em mais antigo responde 204 e nao sobrescreve", async () => {
    await enviar(remessa({ navios: [navio({ navio: "NOVA" })] }));
    vi.setSystemTime(INICIO + 2 * MINUTO);
    const antiga = await enviar(
      remessa({ gerado_em: formatarData(INICIO - MINUTO), navios: [navio({ navio: "ANTIGA" })] }),
    );
    expect(antiga.status).toBe(204);
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const corpo = await (await lerFila(cookie)).json<{ navios: { navio: string }[]; gerado_em: string }>();
    expect(corpo.navios.map((n) => n.navio)).toEqual(["NOVA"]);
    expect(corpo.gerado_em).toBe(formatarData(INICIO));
  });

  it("compara gerado_em como instante e nao como texto, mesmo com outro fuso", async () => {
    vi.setSystemTime(INICIO + 120 * MINUTO);
    await enviar(remessa({ gerado_em: "2026-12-11T12:00:00-03:00", navios: [navio({ navio: "GUARDADA" })] }));
    vi.setSystemTime(INICIO + 130 * MINUTO);
    const outroFuso = await enviar(
      remessa({ gerado_em: "2026-12-11T14:30:00Z", navios: [navio({ navio: "MAIS ANTIGA EM UTC" })] }),
    );
    expect(outroFuso.status).toBe(204);
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const corpo = await (await lerFila(cookie)).json<{ navios: { navio: string }[] }>();
    expect(corpo.navios.map((n) => n.navio)).toEqual(["GUARDADA"]);
    const maisNova = await enviar(
      remessa({ gerado_em: "2026-12-11T15:12:00Z", navios: [navio({ navio: "MAIS NOVA EM UTC" })] }),
    );
    expect(maisNova.status).toBe(204);
    const depois = await (await lerFila(cookie)).json<{ navios: { navio: string }[] }>();
    expect(depois.navios.map((n) => n.navio)).toEqual(["MAIS NOVA EM UTC"]);
  });

  it("gerado_em 11 minutos no futuro responde 400 e 9 minutos responde 204", async () => {
    const futuro = await enviar(remessa({ gerado_em: formatarData(INICIO + 11 * MINUTO) }));
    expect(futuro.status).toBe(400);
    expect(await linhasGuardadas()).toBe(0);
    const quaseFuturo = await enviar(remessa({ gerado_em: formatarData(INICIO + 9 * MINUTO) }));
    expect(quaseFuturo.status).toBe(204);
  });

  it("remessa no futuro recusada nao trava a fila: a seguinte, correta, e aceita", async () => {
    await enviar(remessa({ gerado_em: formatarData(INICIO + 3 * 3600000) }));
    expect((await enviar(remessa())).status).toBe(204);
    expect(await linhasGuardadas()).toBe(1);
  });

  it("grava objeto reconstruido: guarda so os campos conhecidos", async () => {
    await enviar(remessa({ navios: [navio({ navio: "Aço Brasil" })] }));
    const navios = await runInDurableObject(armazenamento(), (_instancia, estado) =>
      estado.storage.sql.exec<{ navios: string }>("SELECT navios FROM fila_vports").one().navios,
    );
    const lista = JSON.parse(navios) as Record<string, unknown>[];
    expect(Object.keys(lista[0] ?? {})).toEqual([
      "navio",
      "situacao",
      "chegada_barra",
      "eta",
      "agencia",
      "operador",
      "terminal",
      "berco",
      "bandeira",
      "comprimento_m",
      "calado_chegada",
      "duv",
      "programacao",
      "cargas",
    ]);
  });
});

describe("GET /api/fila", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
  });

  it("sem sessao responde 401 sem_sessao", async () => {
    const resposta = await chamar(ambiente, pedido("/api/fila"));
    expect(resposta.status).toBe(401);
    expect((await resposta.json<{ erro: string }>()).erro).toBe("sem_sessao");
  });

  it("antes da primeira remessa responde 503 sem_dados com a mensagem do contrato", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const resposta = await lerFila(cookie);
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({
      erro: "sem_dados",
      mensagem: "A fila ainda não foi recebida. Tente em alguns minutos.",
    });
  });

  it("admin e usuario comum recebem 200 no formato do contrato com no-store", async () => {
    const entrada = remessa();
    await enviar(entrada);
    vi.setSystemTime(INICIO + 20000);
    for (const [usuario, senha] of [
      ["ney", SENHA_NEY],
      ["ana", SENHA_ANA],
    ] as const) {
      const cookie = await entrar(ambiente, usuario, senha);
      const resposta = await lerFila(cookie);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("Cache-Control")).toBe("no-store");
      expect(resposta.headers.get("Content-Type")).toContain("application/json");
      expect(await resposta.json()).toEqual({
        versao: 1,
        gerado_em: entrada["gerado_em"],
        recebido_em: formatarData(INICIO),
        desatualizada: false,
        fontes: entrada["fontes"],
        navios: entrada["navios"],
      });
    }
  });

  it("desatualizada fica true so quando recebido_em passa de 90 minutos", async () => {
    await enviar(remessa());
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    vi.setSystemTime(INICIO + 90 * MINUTO);
    expect((await (await lerFila(cookie)).json<{ desatualizada: boolean }>()).desatualizada).toBe(false);
    vi.setSystemTime(INICIO + 90 * MINUTO + 1);
    expect((await (await lerFila(cookie)).json<{ desatualizada: boolean }>()).desatualizada).toBe(true);
  });

  it("ignora parametros de consulta", async () => {
    await enviar(remessa());
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const simples = await (await lerFila(cookie)).text();
    const comConsulta = await (await lerFila(cookie, "?situacao=esperado&limite=1&__proto__=x")).text();
    expect(comConsulta).toBe(simples);
  });

  it("cookie adulterado responde 401", async () => {
    await enviar(remessa());
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const adulterado = `${cookie.slice(0, -2)}${cookie.endsWith("aa") ? "bb" : "aa"}`;
    expect((await lerFila(adulterado)).status).toBe(401);
  });

  it("sessao revogada pelo logout responde 401", async () => {
    await enviar(remessa());
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    expect((await lerFila(cookie)).status).toBe(200);
    await chamar(ambiente, pedido("/api/logout", { metodo: "POST", cabecalhos: comCookie(cookie) }));
    expect((await lerFila(cookie)).status).toBe(401);
  });

  it("usuario removido da lista responde 401 com cookie ainda assinado", async () => {
    await enviar(remessa());
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const semAna = montarAmbiente((await montarUsuarios()).filter((u) => u.usuario !== "ana"), { FILA_TOKEN: TOKEN });
    const resposta = await chamar(semAna, pedido("/api/fila", { cabecalhos: comCookie(cookie) }));
    expect(resposta.status).toBe(401);
  });

  it("erro de leitura do armazenamento responde 500 generico e avisa so com a classe", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    await runInDurableObject(armazenamento(), (_instancia, estado) => {
      estado.storage.sql.exec("DROP TABLE fila_vports");
    });
    const resposta = await lerFila(cookie);
    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toEqual({
      erro: "erro_interno",
      mensagem: "Erro interno. Tente de novo em instantes.",
    });
    const avisos = logs.filter((linha) => linha.includes('"evento":"aviso"'));
    expect(avisos).toHaveLength(1);
    const aviso = JSON.parse(avisos[0] ?? "{}") as Record<string, unknown>;
    expect(aviso["tipo"]).toBe("fila_leitura");
    expect(String(aviso["erro"])).toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/);
    expect(avisos[0]).not.toContain("fila_vports");
    await runInDurableObject(armazenamento(), (_instancia, estado) => {
      estado.storage.sql.exec(
        "CREATE TABLE fila_vports (id INTEGER PRIMARY KEY CHECK (id = 1), gerado_texto TEXT NOT NULL, gerado_em INTEGER NOT NULL, recebido_em INTEGER NOT NULL, fontes TEXT NOT NULL, navios TEXT NOT NULL)",
      );
    });
  });
});

describe("registro e saude", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
  });

  it("fila_recebida traz so navios, fontes e ms, sem conteudo, corpo nem token", async () => {
    await enviar(remessa({ navios: [navio({ navio: "NAVIO-SENTINELA", agencia: "AGENCIA-SENTINELA" })] }));
    const linhas = logs.filter((linha) => linha.includes('"evento":"fila_recebida"'));
    expect(linhas).toHaveLength(1);
    const objeto = JSON.parse(linhas[0] ?? "{}") as Record<string, unknown>;
    expect(Object.keys(objeto)).toEqual([...CAMPOS_POR_EVENTO.fila_recebida]);
    expect(objeto["navios"]).toBe(1);
    expect(objeto["fontes"]).toEqual({ barra: "ok", esperados: "ok", lineup: "falhou" });
    const todo = logs.join("\n");
    for (const proibido of ["SENTINELA", TOKEN, "Bearer", "BOBINAS", "Authorization"]) {
      expect(todo).not.toContain(proibido);
    }
  });

  it.each([
    ["sem_autorizacao", () => enviar(remessa(), { token: "errado" })],
    ["grande", () => enviarBruto(" ".repeat(10), { "Content-Length": "2000000" })],
    ["json", () => enviarBruto("{")],
    ["formato", () => enviar(remessa({ extra: 1 }))],
    ["futuro", () => enviar(remessa({ gerado_em: formatarData(INICIO + 11 * MINUTO) }))],
  ])("fila_rejeitada com motivo %s traz so motivo e ms", async (motivo, disparar) => {
    await disparar();
    const linhas = logs.filter((linha) => linha.includes('"evento":"fila_rejeitada"'));
    expect(linhas).toHaveLength(1);
    const objeto = JSON.parse(linhas[0] ?? "{}") as Record<string, unknown>;
    expect(Object.keys(objeto)).toEqual([...CAMPOS_POR_EVENTO.fila_rejeitada]);
    expect(objeto["motivo"]).toBe(motivo);
    expect(logs.join("\n")).not.toContain(TOKEN);
    expect(logs.join("\n")).not.toContain("errado");
  });

  it("/api/saude traz fila_recebida_em nulo antes e a data depois da remessa", async () => {
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const antes = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).json<Record<string, unknown>>();
    expect(antes["fila_recebida_em"]).toBeNull();
    await enviar(remessa());
    const depois = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).json<Record<string, unknown>>();
    expect(depois["fila_recebida_em"]).toBe(formatarData(INICIO));
  });

  it("migracao cria fila_vports sem perder as tabelas atuais e pode rodar de novo", async () => {
    await entrar(ambiente, "ney", SENHA_NEY);
    const tabelas = await runInDurableObject(armazenamento(), async (_instancia, estado) => {
      const { prepararEsquema } = await import("../../src/coleta/migracao.ts");
      prepararEsquema(estado.storage.sql);
      return estado.storage.sql
        .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .toArray()
        .map((linha) => linha.name);
    });
    for (const esperada of [
      "acessos",
      "coleta_controle",
      "coleta_execucoes",
      "fila_vports",
      "revogadas",
      "sce_estado",
      "sce_viagens",
      "tentativas",
    ]) {
      expect(tabelas).toContain(esperada);
    }
    const acessos = await runInDurableObject(armazenamento(), (_instancia, estado) =>
      estado.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM acessos").one().n,
    );
    expect(acessos).toBe(1);
  });
});
