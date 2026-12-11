import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import { NOME_ARMAZENAMENTO } from "../../src/constantes.ts";
import { MAXIMO_LINHAS_POR_EXECUCAO, novoIdDeExecucao } from "../../src/registro.ts";
import {
  SENHA_ANA,
  SENHA_NEY,
  chamar,
  comCookie,
  cookieAssinado,
  entrar,
  login,
  montarAmbiente,
  montarUsuarios,
  pedido,
} from "./apoio.ts";
import { cenarioPadrao, criarSimulador, emLatin1 } from "./sce.ts";
import type { Simulador } from "./sce.ts";

const CREDENCIAIS = { usuario: "usuario-teste", senha: "senha-teste" };
const INICIO = Date.parse("2026-12-10T12:00:00-03:00");
const MINUTO = 60000;
const DIA = 86400000;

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
  vi.spyOn(console, "info").mockImplementation(guardar);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

function linhasDeLog(): Record<string, unknown>[] {
  return logs.map((linha) => JSON.parse(linha) as Record<string, unknown>);
}

function doEvento(evento: string): Record<string, unknown>[] {
  return linhasDeLog().filter((linha) => linha["evento"] === evento);
}

function posts(sim: Simulador): number {
  return sim.registros.filter((registro) => registro.metodo === "POST").length;
}

function detalhes(sim: Simulador): number {
  return sim.registros.filter((registro) => registro.caminho.startsWith("/PainelViagemSession/")).length;
}

async function execucoesGravadas(): Promise<Record<string, unknown>[]> {
  return runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
    estado.storage.sql.exec("SELECT * FROM coleta_execucoes ORDER BY id").toArray(),
  );
}

describe("trava da coleta", () => {
  it("so uma execucao por vez: a segunda e ignorada ate a trava expirar", async () => {
    await runInDurableObject(destino(), (instancia: Armazenamento) => {
      expect(instancia.iniciarCiclo(INICIO, "a").ignorada).toBe(false);
      expect(instancia.iniciarCiclo(INICIO + 1000, "b").ignorada).toBe(true);
      expect(instancia.iniciarCiclo(INICIO + 54000, "b").ignorada).toBe(true);
      expect(instancia.iniciarCiclo(INICIO + 56000, "b").ignorada).toBe(false);
    });
  });

  it("dono antigo nao escreve nem libera depois que outra execucao assumiu a trava", async () => {
    await runInDurableObject(destino(), (instancia: Armazenamento) => {
      instancia.iniciarCiclo(INICIO, "a");
      instancia.iniciarCiclo(INICIO + 56000, "b");
      expect(instancia.salvarSessao("a", "intruso")).toBe(false);
      expect(instancia.bloquearLogin("a", INICIO + DIA)).toBe(false);
      expect(instancia.registrarEnvioDeLogin("a", INICIO)).toBe(false);
      expect(instancia.fecharCiclo("a", INICIO + 57000, "ok", true, null, 3)).toBe("sem_trava");
      instancia.liberarTrava("a");
      expect(instancia.iniciarCiclo(INICIO + 58000, "c").ignorada).toBe(true);
      expect(instancia.salvarSessao("b", "legitimo")).toBe(true);
      instancia.liberarTrava("b");
      expect(instancia.iniciarCiclo(INICIO + 58000, "c").ignorada).toBe(false);
    });
  });

  it("execucao com a trava ocupada devolve ignorada sem nenhuma requisicao e registra um ciclo", async () => {
    await runInDurableObject(destino(), (instancia: Armazenamento) => {
      instancia.iniciarCiclo(INICIO, "outra");
    });
    const sim = criarSimulador(INICIO + 1000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ignorada");
    expect(sim.registros).toHaveLength(0);
    const ciclos = doEvento("ciclo");
    expect(ciclos).toHaveLength(1);
    expect(ciclos[0]).toMatchObject({ resultado: "ignorada", requisicoes: 0 });
    expect(doEvento("aviso")[0]).toMatchObject({ tipo: "trava_ativa" });
    const gravadas = await execucoesGravadas();
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject({ resultado: "ignorada" });
  });

  it("duas execucoes ao mesmo tempo: uma coleta e a outra e ignorada", async () => {
    const sim = criarSimulador(INICIO);
    const [primeira, segunda] = await Promise.all([
      executarColeta(destino(), CREDENCIAIS, sim.deps),
      executarColeta(destino(), CREDENCIAIS, sim.deps),
    ]);
    expect([primeira, segunda].filter((resultado) => resultado === "ignorada")).toHaveLength(1);
    expect(posts(sim)).toBe(1);
    expect(doEvento("ciclo")).toHaveLength(2);
  });

  it("a trava e liberada no fim e a execucao seguinte coleta", async () => {
    const sim = criarSimulador(INICIO);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    sim.avancar(MINUTO);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).not.toBe("ignorada");
  });
});

describe("limites de requisicoes e tempo", () => {
  it("le no maximo quatro detalhes por execucao e fica dentro de dezesseis requisicoes", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(detalhes(sim)).toBeLessThanOrEqual(4);
    expect(detalhes(sim)).toBeGreaterThan(0);
    expect(sim.registros.length).toBeLessThanOrEqual(16);
    const ciclo = doEvento("ciclo")[0];
    expect(ciclo?.["requisicoes"]).toBe(sim.registros.length);
    expect((ciclo?.["viagens_detalhe"] as unknown[]).length).toBe(detalhes(sim));
  });

  it("escolhe quatro de seis candidatas sem repetir e a seguinte pega as restantes", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const escolhidas = await runInDurableObject(destino(), (instancia: Armazenamento, estado) => {
      const sql = estado.storage.sql;
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = NULL");
      instancia.iniciarCiclo(INICIO + 10 * MINUTO, "teste");
      const vistas: string[] = [];
      for (let indice = 0; indice < 6; indice += 1) {
        const proxima = instancia.proximoDetalhe("teste", INICIO + 10 * MINUTO, true, vistas);
        if (proxima === null) {
          break;
        }
        vistas.push(proxima.viagem);
      }
      return vistas;
    });
    expect(escolhidas.length).toBe(6);
    expect(new Set(escolhidas).size).toBe(6);
  });

  it("sem tempo de parede nao abre detalhe novo depois de quarenta segundos", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.atrasoDaResposta = () => 7000;
    sim.deps.timeoutMs = 45000;
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const usado = sim.agora() - INICIO;
    expect(usado).toBeLessThan(55000);
    expect(doEvento("aviso").some((linha) => linha["tipo"] === "tempo_parede")).toBe(true);
    expect(detalhes(sim)).toBeLessThan(4);
  });

  it("respostas de 19 segundos terminam antes da trava e nenhum sinal passa do tempo restante", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.atrasoDaResposta = () => 19000;
    sim.deps.timeoutMs = 45000;
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("falhou");
    expect(sim.agora() - INICIO).toBeLessThan(55000);
    expect(sim.limitesDeSinal.every((limite) => limite <= 45000)).toBe(true);
    expect(sim.limitesDeSinal.length).toBeLessThanOrEqual(3);
    expect(doEvento("ciclo")[0]).toMatchObject({ resultado: "falhou", motivo: "tempo_esgotado" });
  });

  it("respostas de 30 segundos com o tempo padrao ficam limitadas a 20 segundos e terminam antes da trava", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.atrasoDaResposta = () => 30000;
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("falhou");
    expect(sim.limitesDeSinal.length).toBeGreaterThan(0);
    expect(sim.limitesDeSinal.every((limite) => limite <= 20000)).toBe(true);
    expect(sim.agora() - INICIO).toBeLessThan(55000);
    expect(doEvento("ciclo")[0]).toMatchObject({ resultado: "falhou", motivo: "tempo_esgotado" });
  });

  it("execucao que perdeu a trava antes do envio nao manda o POST de login", async () => {
    const sim = criarSimulador(INICIO);
    const real = destino();
    const roubando = new Proxy(real, {
      get(alvo, propriedade) {
        if (propriedade === "registrarEnvioDeLogin") {
          return async (dono: string, agora: number) => {
            await runInDurableObject(real, (instancia: Armazenamento) => {
              instancia.iniciarCiclo(agora + 56000, "outro");
            });
            return real.registrarEnvioDeLogin(dono, agora);
          };
        }
        return (...argumentos: unknown[]) =>
          (alvo as unknown as Record<string | symbol, (...args: unknown[]) => unknown>)[propriedade]?.(...argumentos);
      },
    });
    const status = await executarColeta(roubando, CREDENCIAIS, sim.deps);
    expect(status).toBe("falhou");
    expect(posts(sim)).toBe(0);
    expect(doEvento("ciclo")[0]).toMatchObject({ motivo: "erro_interno" });
    expect(doEvento("falha")[0]).toMatchObject({ erro: "TravaPerdida" });
  });

  it("tres tempos esgotados seguidos nao aceleram o ritmo nem fazem login extra", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.nuncaResponde = (registro) => registro.caminho.startsWith("/PainelViagem/");
    for (let indice = 0; indice < 3; indice += 1) {
      sim.avancar(MINUTO);
      sim.zerar();
      expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
      expect(posts(sim)).toBe(0);
      expect(sim.registros.length).toBeLessThanOrEqual(16);
    }
    const falhas = (await execucoesGravadas()).filter((linha) => linha["motivo"] === "tempo_esgotado");
    expect(falhas).toHaveLength(3);
  });
});

describe("limite de logins", () => {
  it("vinte execucoes com sem_sessao depois do login geram no maximo dois envios de senha", async () => {
    const cenario = cenarioPadrao();
    cenario.loginNaoCriaSessao = true;
    cenario.semSessaoComo = "nao_autorizado";
    const sim = criarSimulador(INICIO, cenario);
    let total = 0;
    for (let indice = 0; indice < 20; indice += 1) {
      sim.zerar();
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      total += posts(sim);
      sim.avancar(3 * MINUTO);
    }
    expect(total).toBeLessThanOrEqual(2);
    expect(total).toBeGreaterThanOrEqual(1);
    expect(doEvento("aviso").some((linha) => linha["tipo"] === "login_em_espera")).toBe(true);
  });

  it("durante a espera nao ha requisicao a /Login/", async () => {
    const cenario = cenarioPadrao();
    cenario.senhaAceita = false;
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    for (let indice = 0; indice < 5; indice += 1) {
      sim.avancar(MINUTO);
      sim.zerar();
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(sim.registros.some((registro) => registro.caminho.startsWith("/Login/"))).toBe(false);
    }
  });

  it("sessao que vence em menos de dez minutos do ultimo login espera antes de enviar a senha", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.sessaoValida = false;
    sim.zerar();
    sim.avancar(5 * MINUTO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(posts(sim)).toBe(0);
    sim.avancar(6 * MINUTO);
    sim.zerar();
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(posts(sim)).toBe(1);
  });
});

describe("logs e historico", () => {
  it("um ciclo completo emite uma linha de ciclo e linhas de requisicao com a mesma execucao", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const ciclos = doEvento("ciclo");
    expect(ciclos).toHaveLength(1);
    const execucao = ciclos[0]?.["execucao"];
    expect(typeof execucao).toBe("string");
    const requisicoes = doEvento("requisicao");
    expect(requisicoes.length).toBe(sim.registros.length);
    expect(requisicoes.every((linha) => linha["execucao"] === execucao)).toBe(true);
    expect(logs.length).toBeLessThanOrEqual(MAXIMO_LINHAS_POR_EXECUCAO);
    expect(logs.every((linha) => linha.length <= 1024)).toBe(true);
    const gravadas = await execucoesGravadas();
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject({ execucao, resultado: "ok", requisicoes: sim.registros.length });
  });

  it("nunca passa de vinte e tres linhas nem de mil bytes por linha, mesmo com tudo falhando", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDe = () => new Response("erro", { status: 500 });
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(logs.length).toBeLessThanOrEqual(MAXIMO_LINHAS_POR_EXECUCAO);
    expect(logs.every((linha) => linha.length <= 1024)).toBe(true);
    expect(doEvento("ciclo")).toHaveLength(1);
  });

  it("excecao com usuario, senha, cookie e token na mensagem grava so o nome da classe", async () => {
    const sim = criarSimulador(INICIO);
    sim.deps.pausa = () => {
      throw new TypeError("SENTINELA-SENHA SENTINELA-COOKIE SENTINELA-TOKEN SENTINELA-USUARIO");
    };
    await executarColeta(destino(), { usuario: "SENTINELA-USUARIO", senha: "SENTINELA-SENHA" }, sim.deps);
    const estado = await runInDurableObject(destino(), (_instancia: Armazenamento, armazenamento) =>
      JSON.stringify({
        execucoes: armazenamento.storage.sql.exec("SELECT * FROM coleta_execucoes").toArray(),
        controle: armazenamento.storage.sql.exec("SELECT * FROM coleta_controle").toArray(),
      }),
    );
    expect(logs.join("\n")).not.toContain("SENTINELA");
    expect(estado).not.toContain("SENTINELA");
    expect(doEvento("falha")[0]).toMatchObject({ motivo: "erro_interno", erro: "TypeError" });
  });

  it("varredura de valores sentinela em logs, historico e respostas da API", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO + 5 * MINUTO);
    const cenario = cenarioPadrao();
    cenario.cookieDaSessao = "SENTINELACOOKIE";
    cenario.tokenDoFormulario = "SENTINELACSRF".padEnd(20, "X");
    cenario.corpoDoLogin = '{"redirInfo":{"url":"menu"},"extra":"SENTINELACORPO"}';
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), { usuario: "SENTINELAUSUARIO", senha: "SENTINELASENHA" }, sim.deps);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const agora = await (await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }))).text();
    const saude = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).text();
    const historico = JSON.stringify(await execucoesGravadas());
    for (const saida of [logs.join("\n"), agora, saude, historico]) {
      expect(saida).not.toContain("SENTINELA");
    }
  });

  it("rotas de login e de acessos nao emitem nenhuma linha de log", async () => {
    const meta = { "CF-Connecting-IP": "203.0.113.9", "User-Agent": "Navegador/1.0" };
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    await login(ambiente, "ana", "senha-errada-123", meta);
    await login(ambiente, "ana", SENHA_ANA, meta);
    await chamar(ambiente, pedido("/api/acessos", { cabecalhos: comCookie(cookie) }));
    expect(logs).toHaveLength(0);
  });

  it("falha fora da coleta vira uma linha de falha e uma de ciclo sem a mensagem", async () => {
    const quebrado = {
      ...ambiente,
      ARMAZENAMENTO: {
        idFromName: () => {
          throw new RangeError("SENTINELA-DA-EXCECAO");
        },
        get: () => {
          throw new RangeError("SENTINELA-DA-EXCECAO");
        },
      },
    } as unknown as Ambiente;
    const worker = (await import("../../src/index.ts")).default;
    await worker.scheduled({} as ScheduledController, quebrado);
    const falhas = doEvento("falha");
    expect(falhas).toHaveLength(1);
    expect(falhas[0]).toMatchObject({ motivo: "erro_interno", erro: "RangeError" });
    const ciclos = doEvento("ciclo");
    expect(ciclos).toHaveLength(1);
    expect(ciclos[0]).toMatchObject({ resultado: "falhou", motivo: "erro_interno", etapa: "ciclo", requisicoes: 0 });
    expect(ciclos[0]?.["execucao"]).toBe(falhas[0]?.["execucao"]);
    expect(logs.join("\n")).not.toContain("SENTINELA");
  });

  it("numero de viagem adulterado no painel nao chega ao log, ao historico nem a saude", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO + 5 * MINUTO);
    const cenario = cenarioPadrao();
    const adulterado = `<script>alert(1)</script>${"SENTINELA".repeat(60)}`;
    const texto = new TextDecoder("latin1").decode(cenario.painel).replace("data-viagem='8284'", `data-viagem='${adulterado}'`);
    cenario.painel = emLatin1(texto);
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const saude = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).text();
    const historico = JSON.stringify(await execucoesGravadas());
    for (const saida of [logs.join("\n"), saude, historico]) {
      expect(saida).not.toContain("<script");
      expect(saida).not.toContain("SENTINELA");
    }
    expect(sim.registros.some((registro) => registro.caminho.includes("script"))).toBe(false);
  });

  it("o historico guarda sete dias e apaga o que for mais antigo ao gravar", async () => {
    await runInDurableObject(destino(), (instancia: Armazenamento, estado) => {
      const sql = estado.storage.sql;
      const inserir = (execucao: string, inicio: number): void => {
        sql.exec(
          "INSERT INTO coleta_execucoes (execucao, inicio, ms, resultado, requisicoes, login, painel_mudou, viagens_detalhe, mudancas) VALUES (?, ?, 1, 'ok', 1, 0, 0, '[]', 0)",
          execucao,
          inicio,
        );
      };
      inserir("antiga0000000001", INICIO - 8 * DIA);
      inserir("limite0000000001", INICIO - 6 * DIA);
      instancia.registrarExecucao({
        execucao: novoIdDeExecucao(),
        inicio: INICIO,
        ms: 10,
        resultado: "ok",
        motivo: null,
        etapa: null,
        statusHttp: null,
        requisicoes: 3,
        login: false,
        painelMudou: false,
        cartoes: 2,
        viagensDetalhe: [],
        mudancas: 0,
      });
      const restantes = sql
        .exec<{ execucao: string }>("SELECT execucao FROM coleta_execucoes ORDER BY id")
        .toArray()
        .map((linha) => linha.execucao);
      expect(restantes).not.toContain("antiga0000000001");
      expect(restantes).toContain("limite0000000001");
      expect(restantes).toHaveLength(2);
    });
  });

  it("valores fora das listas fechadas nao entram no historico", async () => {
    await runInDurableObject(destino(), (instancia: Armazenamento, estado) => {
      const base = {
        execucao: novoIdDeExecucao(),
        inicio: INICIO,
        ms: 10,
        resultado: "ok",
        motivo: null as string | null,
        etapa: null as string | null,
        statusHttp: null as number | null,
        requisicoes: 1,
        login: false,
        painelMudou: false,
        cartoes: null as number | null,
        viagensDetalhe: [] as string[],
        mudancas: 0,
      };
      instancia.registrarExecucao({ ...base, resultado: "<b>invasor</b>" } as never);
      instancia.registrarExecucao({ ...base, execucao: "texto com espaco e <html>" } as never);
      instancia.registrarExecucao({
        ...base,
        motivo: "SENTINELA-MOTIVO",
        etapa: "SENTINELA-ETAPA",
        statusHttp: 99999,
        viagensDetalhe: ["<script>alert(1)</script>", "x".repeat(500), "1234"],
      } as never);
      const linhas = estado.storage.sql
        .exec<{ motivo: string | null; etapa: string | null; status_http: number | null; viagens_detalhe: string }>(
          "SELECT motivo, etapa, status_http, viagens_detalhe FROM coleta_execucoes",
        )
        .toArray();
      expect(linhas).toHaveLength(1);
      expect(linhas[0]?.motivo).toBeNull();
      expect(linhas[0]?.etapa).toBeNull();
      expect(linhas[0]?.status_http).toBeNull();
      expect(JSON.parse(linhas[0]?.viagens_detalhe ?? "[]")).toEqual(["1234"]);
    });
  });
});

describe("GET /api/saude", () => {
  async function preparar(): Promise<{ admin: string; comum: string; sim: Simulador }> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO + MINUTO);
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    return {
      admin: await entrar(ambiente, "ney", SENHA_NEY),
      comum: await entrar(ambiente, "ana", SENHA_ANA),
      sim,
    };
  }

  it("401 sem sessao, com cookie forjado ou revogado", async () => {
    await preparar();
    expect((await chamar(ambiente, pedido("/api/saude"))).status).toBe(401);
    expect((await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie("sessao=forjado.abc") }))).status).toBe(401);
    const cookie = await cookieAssinado("ney", Date.now());
    expect((await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).status).toBe(200);
    await chamar(ambiente, pedido("/api/logout", { metodo: "POST", cabecalhos: comCookie(cookie), corpo: "" }));
    expect((await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(cookie) }))).status).toBe(401);
  });

  it("401 com sessao expirada", async () => {
    const { admin } = await preparar();
    vi.setSystemTime(INICIO + 40 * DIA);
    expect((await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(admin) }))).status).toBe(401);
  });

  it("403 para usuario comum com o corpo de proibido", async () => {
    const { comum } = await preparar();
    const resposta = await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(comum) }));
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual({ erro: "proibido", mensagem: "Acesso restrito." });
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
  });

  it("405 para qualquer metodo que nao seja GET", async () => {
    const { admin } = await preparar();
    for (const metodo of ["POST", "PUT", "DELETE"]) {
      const resposta = await chamar(ambiente, pedido("/api/saude", { metodo, cabecalhos: comCookie(admin), corpo: "" }));
      expect(resposta.status, metodo).toBe(405);
    }
  });

  it("200 para admin com no-store e o formato exato do contrato", async () => {
    const { admin, sim } = await preparar();
    const resposta = await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(admin) }));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    const corpo = await resposta.json<Record<string, unknown>>();
    expect(Object.keys(corpo)).toEqual([
      "agora",
      "intervalo_coleta_s",
      "ultima_execucao",
      "ultima_leitura_boa",
      "falhas_seguidas",
      "login_bloqueado_ate",
      "sessao_sce",
      "fila_recebida_em",
      "contagem_24h",
      "motivos_24h",
      "execucoes",
    ]);
    expect(corpo["intervalo_coleta_s"]).toBe(60);
    expect(corpo["falhas_seguidas"]).toBe(0);
    expect(corpo["login_bloqueado_ate"]).toBeNull();
    expect(corpo["sessao_sce"]).toBe(true);
    expect(corpo["contagem_24h"]).toEqual({
      ok: 1,
      sem_mudanca: 0,
      falhou: 0,
      layout_mudou: 0,
      sem_credencial: 0,
      ignorada: 0,
    });
    expect(corpo["motivos_24h"]).toEqual({});
    const execucoes = corpo["execucoes"] as Record<string, unknown>[];
    expect(execucoes).toHaveLength(1);
    expect(Object.keys(execucoes[0] ?? {})).toEqual([
      "id",
      "inicio",
      "ms",
      "resultado",
      "motivo",
      "etapa",
      "status_http",
      "requisicoes",
      "login",
      "painel_mudou",
      "cartoes",
      "viagens_detalhe",
      "mudancas",
    ]);
    expect(execucoes[0]).toMatchObject({ resultado: "ok", login: true, requisicoes: sim.registros.length });
    expect(JSON.stringify(corpo)).not.toMatch(/PHPSESSID|autenticada-1|usuario-teste|senha-teste|containersol/);
  });

  it("conta as falhas das ultimas 24 horas por resultado e por motivo, e mostra o bloqueio de login", async () => {
    const { admin, sim } = await preparar();
    sim.cenario.respostaDe = (registro) => (registro.caminho.startsWith("/PainelViagem/") ? new Response("erro", { status: 500 }) : null);
    for (let indice = 0; indice < 3; indice += 1) {
      sim.avancar(MINUTO);
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
    }
    vi.setSystemTime(INICIO + 10 * MINUTO);
    const corpo = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(admin) }))).json<{
      contagem_24h: Record<string, number>;
      motivos_24h: Record<string, number>;
      falhas_seguidas: number;
      execucoes: { resultado: string; motivo: string | null }[];
    }>();
    expect(corpo.contagem_24h["ok"]).toBe(1);
    expect(corpo.contagem_24h["falhou"]).toBe(3);
    expect(corpo.motivos_24h["http_status"]).toBe(3);
    expect(corpo.falhas_seguidas).toBe(3);
    expect(corpo.execucoes[0]).toMatchObject({ resultado: "falhou", motivo: "http_status" });
  });

  it("limita a lista a duzentas execucoes, da mais nova para a mais antiga", async () => {
    const { admin } = await preparar();
    await runInDurableObject(destino(), (_instancia: Armazenamento, estado) => {
      for (let indice = 0; indice < 250; indice += 1) {
        estado.storage.sql.exec(
          "INSERT INTO coleta_execucoes (execucao, inicio, ms, resultado, requisicoes, login, painel_mudou, viagens_detalhe, mudancas) VALUES (?, ?, 1, 'sem_mudanca', 1, 0, 0, '[]', 0)",
          `exec${String(indice).padStart(12, "0")}`,
          INICIO + indice,
        );
      }
    });
    const corpo = await (await chamar(ambiente, pedido("/api/saude", { cabecalhos: comCookie(admin) }))).json<{
      execucoes: { id: string }[];
    }>();
    expect(corpo.execucoes).toHaveLength(200);
    expect(corpo.execucoes[0]?.id).toBe("exec000000000249");
  });
});

describe("/api/agora com motivo", () => {
  it("falha de rede mostra motivo e falhas seguidas e volta a null quando a coleta se recupera", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO + MINUTO);
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    sim.cenario.respostaDe = (registro) => (registro.caminho.startsWith("/PainelViagem/") ? new Response("erro", { status: 500 }) : null);
    sim.avancar(MINUTO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.avancar(MINUTO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const falhou = await (await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }))).json<Record<string, unknown>>();
    expect(falhou["fonte"]).toBe("falhou");
    expect(falhou["motivo"]).toBe("http_status");
    expect(falhou["falhas_seguidas"]).toBe(2);
    sim.cenario.respostaDe = null;
    sim.avancar(MINUTO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const bom = await (await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }))).json<Record<string, unknown>>();
    expect(bom["fonte"]).toBe("ok");
    expect(bom["motivo"]).toBeNull();
    expect(bom["falhas_seguidas"]).toBe(0);
  });
});
