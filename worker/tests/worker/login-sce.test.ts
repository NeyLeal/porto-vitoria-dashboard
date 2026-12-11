import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import { NOME_ARMAZENAMENTO } from "../../src/constantes.ts";
import { SENHA_ANA, chamar, comCookie, entrar, montarAmbiente, montarUsuarios, pedido } from "./apoio.ts";
import { cenarioPadrao, criarSimulador } from "./sce.ts";
import type { Simulador } from "./sce.ts";

const CREDENCIAIS = { usuario: "usuario-teste", senha: "senha-teste" };
const INICIO = Date.parse("2026-12-10T12:00:00-03:00");
const MINUTO = 60000;
const RECUSA =
  "+:var res = '{\\\"result\\\":\\\"ERROR\\\",\\\"errList\\\":[{\\\"fldName\\\":\\\"geral_Login\\\",\\\"msgText\\\":\\\"TPA usuario-teste 998877 n\\u00e3o encontrado!\\\"}],\\\"htmOutput\\\":\\\"SENTINELAHTM\\\"}'; res;";

function destino() {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName(NOME_ARMAZENAMENTO));
}

let ambiente: Ambiente;
let logs: string[];

beforeAll(async () => {
  ambiente = montarAmbiente(await montarUsuarios());
});

beforeEach(() => {
  logs = [];
  const guardar = (...partes: unknown[]) => {
    logs.push(partes.map(String).join(" "));
  };
  vi.spyOn(console, "log").mockImplementation(guardar);
  vi.spyOn(console, "error").mockImplementation(guardar);
  vi.spyOn(console, "warn").mockImplementation(guardar);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

function doEvento(evento: string): Record<string, unknown>[] {
  return logs.map((linha) => JSON.parse(linha) as Record<string, unknown>).filter((linha) => linha["evento"] === evento);
}

function posts(sim: Simulador): number {
  return sim.registros.filter((registro) => registro.metodo === "POST").length;
}

async function bloqueadoAte(): Promise<number> {
  return runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
    estado.storage.sql.exec<{ ate: number }>("SELECT login_bloqueado_ate AS ate FROM sce_estado").one().ate,
  );
}

function agoraDoSimulador(sim: Simulador): number {
  return sim.deps.relogio();
}

async function pedirAgora(alvo: Ambiente, cookie: string): Promise<Response> {
  return chamar(alvo, pedido("/api/agora", { cabecalhos: comCookie(cookie) }));
}

describe("login do SCE com resposta em envelope", () => {
  it("recusa real vira login_recusado com espera de 30 minutos e log sem segredos", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = RECUSA;
    const sim = criarSimulador(INICIO, cenario);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    expect(doEvento("falha")[0]).toMatchObject({ motivo: "login_recusado", etapa: "login_envio" });
    const registro = doEvento("login")[0] ?? {};
    expect(registro).toMatchObject({ resultado: "ERROR", erros: 1, json: true, redir_info: false });
    expect(registro["mensagem_sce"]).toBe("TPA # # não encontrado!");
    expect(registro["chaves"]).toEqual(["result", "errList", "htmOutput"]);
    const texto = logs.join("\n");
    for (const proibido of ["usuario-teste", "senha-teste", "tokenCSRF", "autenticada-1", "SENTINELAHTM", "998877"]) {
      expect(texto).not.toContain(proibido);
    }
    expect(await bloqueadoAte()).toBe(agoraDoSimulador(sim) + 30 * MINUTO);
  });

  it("login aceito em envelope segue para o painel", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = "+:var res = '{\\\"result\\\":\\\"OK\\\",\\\"redirInfo\\\":{\\\"url\\\":\\\"menu\\\"}}'; res;";
    const sim = criarSimulador(INICIO, cenario);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(doEvento("login")[0]).toMatchObject({ resultado: "OK", redir_info: true, mensagem_sce: null });
  });

  it("login aceito e painel sem sessao segue o fluxo de sem_sessao com 30 minutos", async () => {
    const cenario = cenarioPadrao();
    cenario.loginNaoCriaSessao = true;
    cenario.semSessaoComo = "nao_autorizado";
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(doEvento("falha")[0]).toMatchObject({ motivo: "sem_sessao" });
    expect(await bloqueadoAte()).toBe(agoraDoSimulador(sim) + 30 * MINUTO);
  });

  it("resposta ilegivel vira layout_mudou com resposta_login e espera de 10 minutos", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = "<html>SENTINELACORPO</html>";
    const sim = criarSimulador(INICIO, cenario);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("layout_mudou");
    expect(doEvento("falha")[0]).toMatchObject({ motivo: "layout_mudou", etapa: "login_envio", campo: "resposta_login" });
    expect(await bloqueadoAte()).toBe(agoraDoSimulador(sim) + 10 * MINUTO);
    expect(logs.join("\n")).not.toContain("SENTINELACORPO");
  });

  it("duas respostas ilegiveis seguidas geram no maximo um POST de senha a cada 10 minutos", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = "<html>x</html>";
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    for (let indice = 0; indice < 9; indice += 1) {
      sim.avancar(MINUTO);
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
    }
    expect(posts(sim)).toBe(1);
    sim.avancar(2 * MINUTO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(posts(sim)).toBe(2);
  });

  it("500 no POST de login continua com espera de 30 minutos", async () => {
    const cenario = cenarioPadrao();
    cenario.respostaDoPost = () => new Response("x", { status: 500 });
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(await bloqueadoAte()).toBe(agoraDoSimulador(sim) + 30 * MINUTO);
  });
});

describe("GET /api/agora sem leitura boa", () => {
  const CHAVES = ["erro", "falhas_seguidas", "mensagem", "motivo", "ultima_execucao"];

  it("sem execucao anterior traz motivo nulo, zero falhas e ultima execucao nula", async () => {
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const resposta = await pedirAgora(ambiente, cookie);
    expect(resposta.status).toBe(503);
    const corpo = await resposta.json<Record<string, unknown>>();
    expect(Object.keys(corpo).sort()).toEqual(CHAVES);
    expect(corpo).toMatchObject({ erro: "sem_dados", motivo: null, falhas_seguidas: 0, ultima_execucao: null });
  });

  it("com execucao falha traz motivo, falhas e data, so com as chaves do contrato", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = RECUSA;
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const resposta = await pedirAgora(ambiente, cookie);
    expect(resposta.status).toBe(503);
    const corpo = await resposta.json<Record<string, unknown>>();
    expect(Object.keys(corpo).sort()).toEqual(CHAVES);
    expect(corpo).toMatchObject({ motivo: "login_recusado", falhas_seguidas: 1 });
    expect(corpo["ultima_execucao"]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    expect(JSON.stringify(corpo)).not.toMatch(/usuario-teste|TPA|etapa|campo|status_http|mensagem_sce/);
  });

  it("motivo fora da lista vira nulo", async () => {
    await runInDurableObject(destino(), (_instancia: Armazenamento, estado) => {
      estado.storage.sql.exec("UPDATE coleta_controle SET motivo = 'SENTINELA', falhas_seguidas = 3 WHERE id = 1");
    });
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const corpo = await (await pedirAgora(ambiente, cookie)).json<Record<string, unknown>>();
    expect(corpo).toMatchObject({ motivo: null, falhas_seguidas: 3 });
  });

  it("sem sessao continua 401 antes de ler o armazenamento", async () => {
    const resposta = await chamar(ambiente, pedido("/api/agora"));
    expect(resposta.status).toBe(401);
  });

  it("armazenamento que lanca ao ler a situacao nao muda o status", async () => {
    const real = env.ARMAZENAMENTO;
    const falso = {
      idFromName: (nome: string) => real.idFromName(nome),
      get: (id: DurableObjectId) => {
        const stub = real.get(id);
        return new Proxy(stub, {
          get(alvo, propriedade) {
            if (propriedade === "situacaoSemDados") {
              return () => Promise.reject(new Error("SENTINELA"));
            }
            return (alvo as unknown as Record<string | symbol, unknown>)[propriedade];
          },
        });
      },
    };
    const quebrado = { ...ambiente, ARMAZENAMENTO: falso } as unknown as Ambiente;
    const cookie = await entrar(ambiente, "ana", SENHA_ANA);
    const resposta = await pedirAgora(quebrado, cookie);
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({
      erro: "sem_dados",
      mensagem: "Ainda não há dados. Tente em alguns minutos.",
      motivo: null,
      falhas_seguidas: 0,
      ultima_execucao: null,
    });
  });
});
