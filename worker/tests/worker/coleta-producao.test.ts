import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import type { DependenciasDaColeta } from "../../src/coleta/coletor.ts";
import type { DestinoDaColeta } from "../../src/coleta/estado.ts";
import { FONTES } from "../../src/coleta/fontes.ts";
import type { DefinicaoFonte } from "../../src/coleta/fontes.ts";
import { NOME_ARMAZENAMENTO } from "../../src/constantes.ts";
import { localSeguro, registrarFalha } from "../../src/registro.ts";
import agenda from "../amostras/agenda.json?bytes";
import atracado from "../amostras/atracado.html?bytes";
import barra from "../amostras/barra.html?bytes";
import esperado from "../amostras/esperado.html?bytes";
import lineup from "../amostras/lineup.html?bytes";
import painel from "../amostras/painel.json?bytes";

const INICIO = new Date("2026-12-09T10:30:00-03:00");
const CAMPOS_DO_LOG = ["erro", "fonte", "local", "motivo", "ms", "status"];

type Resposta = Uint8Array | "falha" | Response | (() => Response | Promise<Response>);

interface Cenario {
  deps: DependenciasDaColeta;
  respostas: Map<string, Resposta>;
  escolhidas: string[];
  destino: DestinoDaColeta;
}

function armazenamento(): DurableObjectStub<Armazenamento> {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName(NOME_ARMAZENAMENTO));
}

function montar(fontes: readonly DefinicaoFonte[] = FONTES): Cenario {
  const corpos = [atracado, barra, esperado, lineup, painel, agenda];
  const respostas = new Map<string, Resposta>(FONTES.map((fonte, indice) => [fonte.id, corpos[indice] ?? new Uint8Array()]));
  const escolhidas: string[] = [];
  const agoraFixo = new Date(INICIO);
  const deps: DependenciasDaColeta = {
    buscar: async (url) => {
      const fonte = fontes.find((item) => item.url(agoraFixo) === url);
      const resposta = fonte === undefined ? "falha" : respostas.get(fonte.id);
      if (resposta === undefined || resposta === "falha") {
        throw new TypeError("rede");
      }
      if (typeof resposta === "function") {
        return resposta();
      }
      return resposta instanceof Response ? resposta.clone() : new Response(resposta);
    },
    pausa: () => Promise.resolve(),
    timeoutMs: 1000,
    agora: () => agoraFixo,
    fontes,
  };
  const real = armazenamento();
  const destino: DestinoDaColeta = {
    iniciarColeta: async (ids) => {
      const inicio = await real.iniciarColeta(ids);
      escolhidas.push(inicio.fonteId);
      return inicio;
    },
    fontesGuardadas: () => real.fontesGuardadas(),
    gravarColeta: (entrada) => real.gravarColeta(entrada),
  };
  return { deps, respostas, escolhidas, destino };
}

async function coletar(cenario: Cenario, vezes: number): Promise<void> {
  for (let indice = 0; indice < vezes; indice += 1) {
    await executarColeta(cenario.destino, cenario.deps);
  }
}

async function agora(): Promise<Record<string, unknown> | null> {
  const texto = await armazenamento().agoraAtual();
  return texto === null ? null : (JSON.parse(texto) as Record<string, unknown>);
}

function linhasDeLog(espiao: { mock: { calls: unknown[][] } }): Record<string, unknown>[] {
  return espiao.mock.calls.map(([linha]) => JSON.parse(String(linha)) as Record<string, unknown>);
}

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

describe("rodizio com o estado vazio", () => {
  it("coleta os navios nas tres primeiras execucoes e publica o painel logo na primeira", async () => {
    const cenario = montar();
    await coletar(cenario, 1);
    expect(await agora()).toMatchObject({ resumo: { atracados: 6 } });
    await coletar(cenario, 2);
    expect(cenario.escolhidas).toEqual(["atracados", "barra", "esperados"]);
    expect(await agora()).toMatchObject({ resumo: { atracados: 6, na_barra: 3, esperados: 21 } });
  });

  it("repete a fonte de navios que falhou antes de seguir o ciclo", async () => {
    const cenario = montar();
    cenario.respostas.set("atracados", "falha");
    await coletar(cenario, 2);
    expect(cenario.escolhidas).toEqual(["atracados", "atracados"]);
    cenario.respostas.set("atracados", atracado);
    await coletar(cenario, 1);
    expect(cenario.escolhidas).toEqual(["atracados", "atracados", "barra"]);
    await coletar(cenario, 5);
    expect(await agora()).toMatchObject({ resumo: { atracados: 6 } });
  });

  it("nao deixa uma fonte que falha sempre monopolizar as execucoes", async () => {
    const cenario = montar();
    cenario.respostas.set("atracados", "falha");
    await coletar(cenario, 28);
    for (let janela = 0; janela + 7 <= cenario.escolhidas.length; janela += 1) {
      const trecho = new Set(cenario.escolhidas.slice(janela, janela + 7));
      expect(trecho.size, `janela ${String(janela)}`).toBe(6);
    }
    for (let ciclo = 0; ciclo < 4; ciclo += 1) {
      const execucoes = cenario.escolhidas.slice(ciclo * 7, ciclo * 7 + 7);
      expect(execucoes.filter((id) => id === "atracados").length).toBeLessThanOrEqual(2);
    }
  });

  it("le as demais fontes a cada ciclo quando os bercos falham sempre", async () => {
    const cenario = montar();
    cenario.respostas.set("bercos_agora", "falha");
    await coletar(cenario, 24);
    for (let janela = 0; janela + 6 <= cenario.escolhidas.length; janela += 1) {
      expect(new Set(cenario.escolhidas.slice(janela, janela + 6)).size).toBe(6);
    }
    expect(await agora()).toMatchObject({
      resumo: { atracados: 6, na_barra: 3 },
      fontes: { bercos_agora: "falhou", lineup: "ok", bercos_agenda: "ok" },
    });
  });
});

describe("fonte da vez que quebra", () => {
  it("avanca o ponteiro e le as outras cinco quando o parser lanca erro sempre", async () => {
    const quebrada = FONTES.map((fonte) =>
      fonte.id === "lineup"
        ? { ...fonte, interpretar: () => { throw new RangeError("<html>trecho da pagina</html>"); } }
        : fonte,
    );
    const cenario = montar(quebrada);
    await coletar(cenario, 18);
    expect(cenario.escolhidas.filter((id) => id === "lineup")).toHaveLength(3);
    expect(await agora()).toMatchObject({
      resumo: { atracados: 6, na_barra: 3, esperados: 21, bercos_disponiveis: 11 },
      fontes: { lineup: "layout_mudou", atracados: "ok", barra: "ok", esperados: "ok", bercos_agora: "ok", bercos_agenda: "ok" },
    });
  });

  it("avanca o ponteiro mesmo quando a execucao e interrompida no meio", async () => {
    const cenario = montar();
    cenario.deps.agora = () => {
      throw new Error("execucao interrompida");
    };
    await expect(executarColeta(cenario.destino, cenario.deps)).rejects.toThrow();
    expect((await armazenamento().estadoColeta()).ponteiro).toBe(1);
    cenario.deps.agora = () => INICIO;
    await coletar(cenario, 1);
    expect(cenario.escolhidas).toEqual(["atracados", "atracados"]);
    expect((await armazenamento().estadoColeta()).ponteiro).toBe(1);
  });

  it("nao deixa estado parcial quando a gravacao falha", async () => {
    const cenario = montar();
    await coletar(cenario, 1);
    const antes = await armazenamento().estadoColeta();
    await expect(
      runInDurableObject(armazenamento(), (instancia) => {
        instancia.gravarColeta({
          fonteId: "barra",
          status: null as unknown as string,
          hash: "h",
          resultado: "ok",
          dados: "{}",
          corpo: "{}",
          agoraIso: "x",
          leuFonte: true,
        });
      }),
    ).rejects.toThrow();
    const depois = await armazenamento().estadoColeta();
    expect({ ...depois, ponteiro: 0 }).toEqual({ ...antes, ponteiro: 0 });
  });
});

describe("estado guardado nao confiavel", () => {
  async function corromper(id: string, dados: string): Promise<void> {
    await runInDurableObject(armazenamento(), (_instancia, estado) => {
      estado.storage.sql.exec("UPDATE coleta_fontes SET dados = ? WHERE id = ?", dados, id);
    });
  }

  it("trata JSON invalido de uma fonte como fonte sem dados, sem derrubar a coleta", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    await corromper("esperados", "{nao-e-json");
    await expect(coletar(cenario, 6)).resolves.toBeUndefined();
    cenario.respostas.set("atracados", new TextEncoder().encode(new TextDecoder().decode(atracado).replace("MACAÉ", "MACAE")));
    await expect(coletar(cenario, 1)).resolves.toBeUndefined();
    expect(await agora()).toMatchObject({ resumo: { atracados: 6, na_barra: 3, esperados: 0 } });
  });

  it("descarta dado guardado com formato inesperado", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    await corromper("barra", '{"navios":"texto"}');
    await corromper("lineup", '{"a":1}');
    cenario.respostas.set("atracados", new TextEncoder().encode(new TextDecoder().decode(atracado).replace("MACAÉ", "MACAE")));
    await coletar(cenario, 1);
    expect(await agora()).toMatchObject({ resumo: { atracados: 6, na_barra: 0 } });
  });

  it("nao relê dados de outras fontes quando nada mudou", async () => {
    const cenario = montar();
    await coletar(cenario, 6);
    const leituras = vi.spyOn(cenario.destino, "fontesGuardadas");
    await coletar(cenario, 6);
    expect(leituras).not.toHaveBeenCalled();
  });
});

describe("log de falha das fontes", () => {
  async function registrosDaFalha(resposta: Resposta): Promise<Record<string, unknown>[]> {
    const espiao = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const cenario = montar();
    cenario.respostas.set("atracados", resposta);
    await coletar(cenario, 1);
    return linhasDeLog(espiao).filter((linha) => "motivo" in linha);
  }

  it("registra o status HTTP", async () => {
    const [registro] = await registrosDaFalha(() => new Response("<html>erro interno</html>", { status: 503 }));
    expect(registro).toEqual({ fonte: "atracados", motivo: "http_status", status: 503, local: null, erro: null, ms: expect.any(Number) });
  });

  it("registra destino de redirecionamento sem query nem fragmento e sem cookie", async () => {
    const longo = "a".repeat(5000);
    const casos = [
      `https://evil.test/p/x?token=segredo#parte`,
      `https://evil.test/${longo}`,
      `https://service.vports.com.br/outro?x=1`,
    ];
    for (const destino of casos) {
      const [registro] = await registrosDaFalha(
        () => new Response(null, { status: 302, headers: { Location: destino, "Set-Cookie": "PHPSESSID=segredo123; path=/" } }),
      );
      expect(registro?.["motivo"]).toBe("redirecionamento_recusado");
      expect(Object.keys(registro ?? {}).sort()).toEqual(CAMPOS_DO_LOG);
      const local = String(registro?.["local"]);
      expect(local.length).toBeLessThanOrEqual(200);
      expect(local).not.toMatch(/[?#]|segredo|PHPSESSID/);
      await reset();
      vi.restoreAllMocks();
    }
  });

  it("registra so o nome do erro de rede, nunca a mensagem", async () => {
    const [registro] = await registrosDaFalha(() => {
      throw new TypeError("<html>pagina com dados</html>");
    });
    expect(registro).toMatchObject({ motivo: "rede", erro: "TypeError", status: 0 });
    expect(JSON.stringify(registro)).not.toContain("pagina");
  });

  it("registra layout_mudou com o nome do erro de layout", async () => {
    const [registro] = await registrosDaFalha(new TextEncoder().encode("<html>nada</html>"));
    expect(registro).toMatchObject({ fonte: "atracados", motivo: "layout_mudou", erro: expect.stringMatching(/^[A-Za-z]{1,40}$/) });
  });

  it("registra tempo esgotado e resposta vazia", async () => {
    const [vazio] = await registrosDaFalha(new Uint8Array());
    expect(vazio?.["motivo"]).toBe("vazio");
    await reset();
    vi.restoreAllMocks();
    const espiao = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const cenario = montar();
    cenario.deps.timeoutMs = 20;
    cenario.respostas.set("atracados", () => new Promise<Response>(() => undefined));
    await coletar(cenario, 1);
    expect(linhasDeLog(espiao).find((linha) => "motivo" in linha)?.["motivo"]).toBe("tempo_esgotado");
  });

  it("limpa caracteres de controle e de formatacao e limita o tamanho do local", () => {
    const local = localSeguro("evil.test", `/a‮b\u0000c${"x".repeat(500)}`);
    expect(local).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(Array.from(local).length).toBeLessThanOrEqual(200);
    const espiao = vi.spyOn(console, "log").mockImplementation(() => undefined);
    registrarFalha("lineup", { motivo: "rede", status: 1.5, local: "h/‮x", erro: "Erro com espaco" }, 3);
    const [linha] = linhasDeLog(espiao);
    expect(linha).toEqual({ fonte: "lineup", motivo: "rede", status: 0, local: "h/x", erro: null, ms: 3 });
  });
});
