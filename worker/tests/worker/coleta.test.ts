import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import type { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import type { DependenciasDaColeta } from "../../src/coleta/coletor.ts";
import { FONTES } from "../../src/coleta/fontes.ts";
import type { DefinicaoFonte } from "../../src/coleta/fontes.ts";
import type { EntradaColeta } from "../../src/coleta/estado.ts";
import type { PaginaPcn } from "../../src/coleta/tipos.ts";
import { NOME_ARMAZENAMENTO } from "../../src/constantes.ts";
import worker from "../../src/index.ts";
import agenda from "../amostras/agenda.json?bytes";
import atracado from "../amostras/atracado.html?bytes";
import barra from "../amostras/barra.html?bytes";
import esperado from "../amostras/esperado.html?bytes";
import lineup from "../amostras/lineup.html?bytes";
import painel from "../amostras/painel.json?bytes";
import { SENHA_NEY, chamar, comCookie, cookieAssinado, entrar, montarAmbiente, montarUsuarios, pedido } from "./apoio.ts";

const INICIO = new Date("2026-12-09T10:30:00-03:00");
const CINCO_MINUTOS = 300000;

type Respostas = Map<string, Uint8Array | "falha">;

interface Cenario {
  deps: DependenciasDaColeta;
  respostas: Respostas;
  relogio: { agora: Date };
  chamadas: string[];
  interpretacoes: string[];
}

function armazenamento(): DurableObjectStub<Armazenamento> {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName(NOME_ARMAZENAMENTO));
}

function respostasDasAmostras(): Respostas {
  const corpos = [atracado, barra, esperado, lineup, painel, agenda];
  return new Map(FONTES.map((fonte, indice) => [fonte.id, corpos[indice] ?? new Uint8Array()]));
}

function montar(fontes: readonly DefinicaoFonte[] = FONTES): Cenario {
  const respostas = respostasDasAmostras();
  const relogio = { agora: new Date(INICIO) };
  const chamadas: string[] = [];
  const interpretacoes: string[] = [];
  const contadas = fontes.map((fonte) => ({
    ...fonte,
    interpretar: (conteudo: string) => {
      interpretacoes.push(fonte.id);
      return fonte.interpretar(conteudo);
    },
  }));
  const deps: DependenciasDaColeta = {
    buscar: (url) => {
      const fonte = fontes.find((item) => item.url(relogio.agora) === url);
      chamadas.push(fonte?.id ?? "desconhecida");
      const corpo = fonte === undefined ? "falha" : respostas.get(fonte.id);
      if (corpo === undefined || corpo === "falha") {
        return Promise.reject(new Error("rede"));
      }
      return Promise.resolve(new Response(corpo));
    },
    pausa: () => Promise.resolve(),
    timeoutMs: 1000,
    agora: () => relogio.agora,
    fontes: contadas,
  };
  return { deps, respostas, relogio, chamadas, interpretacoes };
}

async function coletar(cenario: Cenario, vezes: number, passoMs = 0): Promise<void> {
  for (let indice = 0; indice < vezes; indice += 1) {
    await executarColeta(armazenamento(), cenario.deps);
    cenario.relogio.agora = new Date(cenario.relogio.agora.getTime() + passoMs);
  }
}

async function agoraAtual(): Promise<Record<string, unknown> | null> {
  const texto = await armazenamento().agoraAtual();
  return texto === null ? null : (JSON.parse(texto) as Record<string, unknown>);
}

function entrada(sobrescritas: Partial<EntradaColeta> = {}): EntradaColeta {
  return {
    fonteId: "atracados",
    status: "ok",
    hash: "h1",
    resultado: "ok",
    dados: "{}",
    corpo: '{"a":1}',
    agoraIso: "2026-12-09T10:30:00-03:00",
    leuFonte: true,
    ...sobrescritas,
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("armazenamento da coleta", () => {
  it("comeca sem dados e com o ponteiro em zero", async () => {
    expect(await armazenamento().estadoColeta()).toEqual({ ponteiro: 0, fontes: [] });
    expect(await armazenamento().agoraAtual()).toBeNull();
  });

  it("grava fonte, corpo e avanca o ponteiro de forma circular", async () => {
    const destino = armazenamento();
    await destino.gravarColeta(entrada());
    const estado = await destino.estadoColeta();
    expect(estado.ponteiro).toBe(1);
    expect(estado.fontes).toEqual([{ id: "atracados", hash: "h1", resultado: "ok", status: "ok", dados: "{}" }]);
    for (let indice = 0; indice < 5; indice += 1) {
      await destino.gravarColeta(entrada({ fonteId: `f${String(indice)}` }));
    }
    expect((await destino.estadoColeta()).ponteiro).toBe(0);
  });

  it("compoe a resposta com versao e horarios", async () => {
    await armazenamento().gravarColeta(entrada());
    expect(await agoraAtual()).toEqual({
      versao: 2,
      coletado_em: "2026-12-09T10:30:00-03:00",
      verificado_em: "2026-12-09T10:30:00-03:00",
      a: 1,
    });
  });

  it("preserva hash, resultado e dados quando a leitura falha", async () => {
    const destino = armazenamento();
    await destino.gravarColeta(entrada());
    await destino.gravarColeta(
      entrada({
        status: "falhou",
        hash: null,
        resultado: null,
        dados: null,
        corpo: null,
        leuFonte: false,
        agoraIso: "2026-12-09T11:00:00-03:00",
      }),
    );
    const linha = (await destino.estadoColeta()).fontes[0];
    expect(linha).toEqual({ id: "atracados", hash: "h1", resultado: "ok", status: "falhou", dados: "{}" });
    expect(await agoraAtual()).toMatchObject({
      coletado_em: "2026-12-09T10:30:00-03:00",
      verificado_em: "2026-12-09T10:30:00-03:00",
    });
  });

  it("avanca a verificacao sem mudar a coleta quando o corpo e igual", async () => {
    const destino = armazenamento();
    await destino.gravarColeta(entrada());
    await destino.gravarColeta(entrada({ agoraIso: "2026-12-09T10:35:00-03:00" }));
    expect(await agoraAtual()).toMatchObject({
      coletado_em: "2026-12-09T10:30:00-03:00",
      verificado_em: "2026-12-09T10:35:00-03:00",
    });
    await destino.gravarColeta(entrada({ corpo: '{"a":2}', agoraIso: "2026-12-09T10:40:00-03:00" }));
    expect(await agoraAtual()).toMatchObject({
      a: 2,
      coletado_em: "2026-12-09T10:40:00-03:00",
      verificado_em: "2026-12-09T10:40:00-03:00",
    });
  });

  it("usa a coleta como verificacao quando so a falha foi gravada com corpo", async () => {
    await armazenamento().gravarColeta(entrada({ leuFonte: false }));
    expect(await agoraAtual()).toMatchObject({ verificado_em: "2026-12-09T10:30:00-03:00" });
  });

  it("grava tudo ou nada na mesma transacao", async () => {
    const destino = armazenamento();
    await destino.gravarColeta(entrada());
    const estado = await runInDurableObject(destino, (instancia) => {
      expect(() => {
        instancia.gravarColeta(entrada({ fonteId: "x", status: null as unknown as string }));
      }).toThrow();
      return instancia.estadoColeta();
    });
    expect(estado.ponteiro).toBe(1);
    expect(estado.fontes.map((linha) => linha.id)).toEqual(["atracados"]);
  });
  it("nao cria tabela alem das previstas para a coleta", async () => {
    const tabelas = await runInDurableObject(armazenamento(), (_instancia, estado) =>
      estado.storage.sql
        .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'coleta%'")
        .toArray()
        .map((linha) => linha.name)
        .sort(),
    );
    expect(tabelas).toEqual(["coleta_estado", "coleta_fontes"]);
  });
});

describe("execucao da coleta", () => {
  it("le uma fonte por execucao em rodizio ate completar as seis", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    expect(cenario.chamadas).toEqual(FONTES.map((fonte) => fonte.id));
    const agora = await agoraAtual();
    expect(agora).toMatchObject({
      versao: 2,
      resumo: { atracados: 6, na_barra: 3, esperados: 21, bercos_disponiveis: 11 },
      fontes: {
        atracados: "ok",
        barra: "ok",
        esperados: "ok",
        lineup: "ok",
        bercos_agora: "ok",
        bercos_agenda: "ok",
        sce: "sem_credencial",
      },
    });
    expect(await armazenamento().estadoColeta()).toMatchObject({ ponteiro: 0 });
  });

  it("volta a primeira fonte depois da sexta", async () => {
    const cenario = montar();
    await coletar(cenario, 7);
    expect(cenario.chamadas[6]).toBe("atracados");
  });

  it("nao interpreta de novo um corpo igual ao anterior", async () => {
    const cenario = montar();
    await coletar(cenario, 18, CINCO_MINUTOS);
    expect(cenario.interpretacoes).toHaveLength(6);
  });

  it("interpreta de novo quando o corpo muda", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    cenario.respostas.set("atracados", new TextEncoder().encode(new TextDecoder().decode(atracado).replace("MACAÉ", "MACAE")));
    await coletar(cenario, 6);
    expect(cenario.interpretacoes.filter((id) => id === "atracados")).toHaveLength(2);
    expect(cenario.interpretacoes.filter((id) => id === "barra")).toHaveLength(1);
  });

  it("marca falhou, mantem o dado bom e tenta duas vezes", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    const antes = await agoraAtual();
    cenario.respostas.set("atracados", "falha");
    cenario.chamadas.length = 0;
    await coletar(cenario, 1, CINCO_MINUTOS);
    expect(cenario.chamadas).toEqual(["atracados", "atracados"]);
    const depois = await agoraAtual();
    expect(depois).toMatchObject({
      resumo: { atracados: 6 },
      fontes: { atracados: "falhou" },
      coletado_em: (antes as { coletado_em: string }).coletado_em,
      verificado_em: (antes as { verificado_em: string }).verificado_em,
    });
  });

  it("marca layout_mudou e mantem o dado bom", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    cenario.respostas.set("barra", new TextEncoder().encode("<html>nada</html>"));
    await coletar(cenario, 2);
    expect(await agoraAtual()).toMatchObject({
      resumo: { na_barra: 3 },
      fontes: { barra: "layout_mudou" },
    });
  });

  it("marca layout_mudou para corpo com bytes invalidos", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    cenario.respostas.set("atracados", Uint8Array.of(0xff, 0xfe, 0x00, 0x41));
    await coletar(cenario, 7);
    expect(await agoraAtual()).toMatchObject({ resumo: { atracados: 6 }, fontes: { atracados: "layout_mudou" } });
  });

  it("recupera a fonte quando ela volta ao normal", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    cenario.respostas.set("atracados", "falha");
    await coletar(cenario, 6);
    expect(await agoraAtual()).toMatchObject({ fontes: { atracados: "falhou" } });
    cenario.respostas.set("atracados", atracado);
    await coletar(cenario, 6);
    expect(await agoraAtual()).toMatchObject({ fontes: { atracados: "ok" } });
  });

  it("avanca a verificacao sem mudar a coleta quando nada mudou", async () => {
    const cenario = montar();
    await coletar(cenario, 6, 0);
    const primeira = await agoraAtual();
    cenario.relogio.agora = new Date(INICIO.getTime() + 30 * 60000);
    await coletar(cenario, 6, 0);
    const segunda = await agoraAtual();
    expect((segunda as { coletado_em: string }).coletado_em).toBe((primeira as { coletado_em: string }).coletado_em);
    expect((segunda as { verificado_em: string }).verificado_em).toBe("2026-12-09T11:00:00-03:00");
  });

  it("nao publica dados quando a primeira fonte falha", async () => {
    const cenario = montar();
    cenario.respostas.set("atracados", "falha");
    await coletar(cenario, 1);
    expect(await armazenamento().agoraAtual()).toBeNull();
    const estado = await armazenamento().estadoColeta();
    expect(estado.ponteiro).toBe(1);
    expect(estado.fontes[0]).toMatchObject({ id: "atracados", status: "falhou", dados: null });
  });

  it("publica dados parciais depois da primeira fonte lida", async () => {
    const cenario = montar();
    await coletar(cenario, 1);
    expect(await agoraAtual()).toMatchObject({
      resumo: { atracados: 6, na_barra: 0 },
      fontes: { atracados: "ok", barra: "falhou", lineup: "falhou" },
    });
  });

  it("recusa corpo consolidado acima de um megabyte e meio", async () => {
    const navio = {
      duv: "1",
      identificador: "1/2026",
      berco: "a".repeat(300),
      navio: "b".repeat(300),
      bandeira: "c".repeat(300),
      comprimentoM: 1,
      caladoChegada: "d".repeat(300),
      caladoSaida: "e".repeat(300),
      agencia: "f".repeat(300),
      cais: "g".repeat(300),
      operador: "h".repeat(300),
      data1: null,
      data2: null,
      terminal: "i".repeat(300),
      cargas: Array.from({ length: 10 }, () => ({
        operacao: "embarque",
        mercadoria: "j".repeat(300),
        quantidade: 1,
        unidade: null,
        embalagem: "k".repeat(300),
      })),
    };
    const gigante: PaginaPcn = { atualizadaEm: null, navios: Array.from({ length: 500 }, (_, i) => ({ ...navio, duv: String(i) })) };
    const base = FONTES[0];
    if (base === undefined) {
      throw new Error("sem fonte");
    }
    const cenario = montar([{ ...base, interpretar: () => gigante }]);
    await coletar(cenario, 1);
    expect(await armazenamento().agoraAtual()).toBeNull();
    expect((await armazenamento().estadoColeta()).fontes[0]).toMatchObject({ status: "layout_mudou", dados: null });
  });

  it("envia so User-Agent e Accept nas requisicoes", async () => {
    const cabecalhos: string[][] = [];
    const cenario = montar();
    const original = cenario.deps.buscar;
    cenario.deps.buscar = (url, init) => {
      cabecalhos.push(Object.keys(init.headers as Record<string, string>).sort());
      return original(url, init);
    };
    await coletar(cenario, 6);
    expect(cabecalhos).toHaveLength(6);
    expect(cabecalhos.every((chaves) => chaves.join() === "Accept,User-Agent")).toBe(true);
  });
});

describe("evento agendado", () => {
  it("coleta uma fonte pelo gatilho agendado usando a rede", async () => {
    const buscar = vi.fn<typeof fetch>(() => Promise.resolve(new Response(atracado)));
    vi.stubGlobal("fetch", buscar);
    await worker.scheduled({} as ScheduledController, montarAmbiente([]));
    vi.unstubAllGlobals();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar.mock.calls[0]?.[0]).toBe("https://service.vports.com.br/online/pcn/pcn.php?operacao=Atracado");
    expect(buscar.mock.calls[0]?.[1]?.redirect).toBe("manual");
    expect(await agoraAtual()).toMatchObject({ resumo: { atracados: 6 } });
  });

  it("nao propaga erro quando a rede falha", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("rede")));
    await expect(worker.scheduled({} as ScheduledController, montarAmbiente([]))).resolves.toBeUndefined();
    vi.unstubAllGlobals();
    expect((await armazenamento().estadoColeta()).ponteiro).toBe(1);
  });
});

describe("rota /api/agora", () => {
  let ambiente: Ambiente;
  let cookieValido: string;
  const leituras = vi.fn();

  beforeAll(async () => {
    const usuarios = await montarUsuarios();
    ambiente = montarAmbiente(usuarios, {
      ARMAZENAMENTO: {
        idFromName: (nome: string) => env.ARMAZENAMENTO.idFromName(nome),
        get: (id: DurableObjectId) => {
          leituras();
          return env.ARMAZENAMENTO.get(id);
        },
      } as unknown as Ambiente["ARMAZENAMENTO"],
    });
    cookieValido = await entrar(ambiente, "ney", SENHA_NEY);
    leituras.mockClear();
  });

  it("responde 401 sem tocar no armazenamento para sessoes invalidas", async () => {
    leituras.mockClear();
    const adulterado = `${cookieValido.slice(0, -2)}xx`;
    const expirado = await cookieAssinado("ney", Date.now() - 365 * 86400000);
    for (const cabecalhos of [{}, comCookie(adulterado), comCookie("sessao=lixo"), comCookie(expirado)]) {
      const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos }));
      expect(resposta.status).toBe(401);
      expect(await resposta.json()).toMatchObject({ erro: "sem_sessao" });
    }
    expect(leituras).not.toHaveBeenCalled();
  });

  it("responde 503 sem_dados antes da primeira coleta", async () => {
    const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookieValido) }));
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toMatchObject({ erro: "sem_dados" });
  });

  it("responde 200 com o corpo coletado e cabecalhos seguros", async () => {
    await coletar(montar(), 6);
    const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookieValido) }));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(resposta.headers.get("Cache-Control")).toContain("no-store");
    expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(resposta.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const corpo = await resposta.json<{
      versao: number;
      fontes: Record<string, string>;
      navios: { conferencias: unknown[] }[];
      verificado_em: string;
    }>();
    expect(corpo.versao).toBe(2);
    expect(corpo.fontes["sce"]).toBe("sem_credencial");
    expect(corpo.navios.every((navio) => Array.isArray(navio.conferencias))).toBe(true);
    expect(typeof corpo.verificado_em).toBe("string");
  });

  it("continua aceitando login enquanto a coleta roda", async () => {
    const [login, ,] = await Promise.all([entrar(ambiente, "ney", SENHA_NEY), coletar(montar(), 3), Promise.resolve()]);
    expect(login).toContain("sessao=");
  });
});
