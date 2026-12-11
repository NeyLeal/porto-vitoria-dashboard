import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import { prepararEsquema } from "../../src/coleta/migracao.ts";
import { NOME_ARMAZENAMENTO } from "../../src/constantes.ts";
import worker from "../../src/index.ts";
import painelAbertos from "../amostras/sce/painel-abertos.html?bytes";
import {
  SENHA_NEY,
  chamar,
  comCookie,
  cookieAssinado,
  entrar,
  montarAmbiente,
  montarUsuarios,
  pedido,
} from "./apoio.ts";
import { cenarioPadrao, criarSimulador } from "./sce.ts";
import { FalhaSce } from "../../src/coleta/tipos.ts";

const CREDENCIAIS = { usuario: "usuario-teste", senha: "senha-teste" };
const INICIO = Date.parse("2026-12-10T12:00:00-03:00");

function destino() {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName(NOME_ARMAZENAMENTO));
}

interface Operacao {
  viagem: string;
  navio: string;
  tipo: string;
  situacao: string;
  produto: string | null;
  porcentagem: number | null;
  poroes: unknown[];
  producao: unknown[];
}

interface CorpoAgora {
  versao: number;
  lido_em: string;
  verificado_em: string;
  fonte: string;
  resumo: Record<string, unknown>;
  operacoes: Operacao[];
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
  vi.restoreAllMocks();
  await reset();
});

async function agora(): Promise<CorpoAgora> {
  const cookie = await entrar(ambiente, "ney", SENHA_NEY);
  const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }));
  expect(resposta.status).toBe(200);
  return resposta.json<CorpoAgora>();
}

describe("coleta do SCE", () => {
  it("primeiro ciclo faz login e le o painel em tres requisicoes com um segundo entre elas", async () => {
    const sim = criarSimulador(INICIO);
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("ok");
    expect(sim.registros.slice(0, 3).map((registro) => `${registro.metodo} ${registro.caminho.split("?")[0] ?? ""}`)).toEqual([
      "GET /Login/",
      "POST /Login/",
      "GET /PainelViagem/PainelViagem.php",
    ]);
    expect(sim.registros.length).toBeLessThanOrEqual(4);
    expect(sim.esperas.every((espera) => espera >= 1000)).toBe(true);
    const corpo = await agora();
    expect(corpo.versao).toBe(3);
    expect(corpo.fonte).toBe("ok");
    expect(corpo.operacoes).toHaveLength(15);
    expect(Object.keys(corpo)).toEqual(["versao", "lido_em", "verificado_em", "fonte", "resumo", "operacoes"]);
  });

  it("nunca passa de quatro requisicoes por execucao e usa o cookie so no SCE", async () => {
    const sim = criarSimulador(INICIO);
    for (let indice = 0; indice < 6; indice += 1) {
      sim.zerar();
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(sim.registros.length).toBeLessThanOrEqual(4);
      expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(
        true,
      );
      sim.avancar(120000);
    }
  });

  it("segundo ciclo reaproveita a sessao, nao faz login e le detalhes diferentes a cada vez", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.zerar();
    sim.avancar(120000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.some((registro) => registro.metodo === "POST")).toBe(false);
    expect(sim.registros[0]?.cookie).toBe("PHPSESSID=autenticada-1");
    const vistas = new Set<string>();
    for (let indice = 0; indice < 8; indice += 1) {
      sim.zerar();
      sim.avancar(120000);
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      const alvo = sim.registros.find((registro) => registro.caminho.includes("vViagem="));
      if (alvo !== undefined) {
        vistas.add(alvo.caminho);
      }
    }
    expect(vistas.size).toBeGreaterThan(3);
  });

  it("senha recusada: um unico POST em 30 minutos e novo POST depois", async () => {
    const cenario = cenarioPadrao();
    cenario.senhaAceita = false;
    const sim = criarSimulador(INICIO, cenario);
    let posts = 0;
    for (let indice = 0; indice < 15; indice += 1) {
      sim.zerar();
      const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(status).toBe("falhou");
      posts += sim.registros.filter((registro) => registro.metodo === "POST").length;
      sim.avancar(120000);
    }
    expect(posts).toBe(1);
    sim.avancar(60 * 60000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(1);
  });

  it("sem credencial: nenhuma requisicao e /api/agora fica em 503", async () => {
    const sim = criarSimulador(INICIO);
    const status = await executarColeta(destino(), { usuario: undefined, senha: undefined }, sim.deps);
    expect(status).toBe("sem_credencial");
    expect(sim.registros).toHaveLength(0);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }));
    expect(resposta.status).toBe(503);
  });

  it("credencial com emoji nao sai do Worker", async () => {
    const sim = criarSimulador(INICIO);
    const status = await executarColeta(destino(), { usuario: "ok", senha: "senha😀" }, sim.deps);
    expect(status).toBe("falhou");
    expect(sim.registros).toHaveLength(0);
    expect(logs.join("\n")).toContain("credencial_invalida");
  });

  it("sessao expirada: um unico novo login e o painel de novo", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.sessaoValida = false;
    sim.zerar();
    sim.avancar(120000);
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("ok");
    expect(sim.registros.map((registro) => registro.metodo)).toEqual(["GET", "GET", "POST", "GET"]);
  });

  it("redirecionamento para outro host e recusado sem chamar o host de fora", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDe = (registro) =>
      registro.caminho.startsWith("/Login/") && registro.metodo === "GET"
        ? new Response(null, { status: 302, headers: { Location: "https://evil.example/captura" } })
        : null;
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("falhou");
    expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(
      true,
    );
    expect(logs.join("\n")).toContain("redirecionamento_recusado");
  });

  it("POST de login com 302 vira login_recusado e bloqueia por 30 minutos", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDoPost = () => new Response(null, { status: 302, headers: { Location: "/Login/" } });
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    expect(logs.join("\n")).toContain("login_recusado");
    sim.zerar();
    sim.avancar(120000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(0);
  });

  it("pagina de 3 MB vira grande_demais", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.painel = new Uint8Array(3 * 1024 * 1024);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    expect(logs.join("\n")).toContain("grande_demais");
  });

  it("mil cartoes viram layout_mudou e o corpo anterior e mantido", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const antes = await agora();
    const texto = new TextDecoder("latin1").decode(painelAbertos);
    const inicio = texto.indexOf('<div style="background');
    const fim = texto.lastIndexOf("</div>");
    const bloco = texto.slice(inicio, fim);
    const gigante = texto.slice(0, inicio) + bloco.repeat(70) + texto.slice(fim);
    sim.cenario.painel = Uint8Array.from(gigante, (letra) => letra.charCodeAt(0) & 255);
    sim.avancar(120000);
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("layout_mudou");
    const depois = await agora();
    expect(depois.lido_em).toBe(antes.lido_em);
    expect(depois.fonte).toBe("layout_mudou");
    expect(depois.operacoes).toHaveLength(antes.operacoes.length);
  });

  it("falha de rede mantem lido_em e muda verificado_em", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const antes = await agora();
    sim.cenario.respostaDe = () => new Response("erro", { status: 500 });
    sim.avancar(600000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    const depois = await agora();
    expect(depois.lido_em).toBe(antes.lido_em);
    expect(depois.verificado_em).not.toBe(antes.verificado_em);
    expect(depois.fonte).toBe("falhou");
  });

  it("viagem que sai do painel aberto passa pelo painel de encerradas e some depois de 48 horas", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const aberto = new TextDecoder("latin1").decode(painelAbertos);
    const primeira = /data-viagem="(\d+)"/.exec(aberto)?.[1] ?? "";
    const semPrimeira = aberto.replace(`data-viagem="${primeira}"`, 'data-viagem="1"');
    const parcial = Uint8Array.from(
      semPrimeira.replace(/<div[^>]*data-viagem="1"[\s\S]*?<\/div>\s*<\/div>/, ""),
      (letra) => letra.charCodeAt(0) & 255,
    );
    sim.cenario.painel = parcial;
    const encerrada = new TextDecoder("latin1").decode(sim.cenario.encerrados);
    const idEncerrada = /data-viagem="(\d+)"/.exec(encerrada)?.[1] ?? "";
    sim.cenario.encerrados = Uint8Array.from(
      encerrada.replace(`data-viagem="${idEncerrada}"`, `data-viagem="${primeira}"`),
      (letra) => letra.charCodeAt(0) & 255,
    );
    sim.avancar(120000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const com = await agora();
    expect(com.operacoes.some((operacao) => operacao.viagem === primeira)).toBe(true);
    sim.cenario.encerrados = sim.cenario.encerrados.slice();
    for (let indice = 0; indice < 3; indice += 1) {
      sim.avancar(120000);
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
    }
    sim.avancar(49 * 3600000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const sem = await agora();
    expect(sem.operacoes.some((operacao) => operacao.viagem === primeira)).toBe(false);
  });

  it("log tem so campos fixos e nenhum valor sentinela", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDe = (registro) =>
      registro.caminho.startsWith("/Login/") && registro.metodo === "GET"
        ? new Response("SENTINELA-DO-CORPO", { status: 500, headers: { "X-Sentinela": "SENTINELA-CABECALHO" } })
        : null;
    await executarColeta(destino(), { usuario: "SENTINELA-USUARIO", senha: "SENTINELA-SENHA" }, sim.deps);
    const todo = logs.join("\n");
    expect(todo).not.toContain("SENTINELA");
    for (const linha of logs) {
      const objeto = JSON.parse(linha) as Record<string, unknown>;
      expect(Object.keys(objeto).every((chave) => ["fonte", "motivo", "status", "etapa", "ms"].includes(chave))).toBe(
        true,
      );
    }
  });

  it("painel com o mesmo hash nao e processado de novo e um painel diferente volta a ser", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    await runInDurableObject(destino(), (_instancia: Armazenamento, estado) => {
      estado.storage.sql.exec("UPDATE sce_viagens SET navio = 'MARCA-LOCAL'");
    });
    sim.avancar(120000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const aposIgual = await runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
      estado.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sce_viagens WHERE navio = 'MARCA-LOCAL'").one().n,
    );
    expect(aposIgual).toBeGreaterThan(0);
    const texto = new TextDecoder("latin1").decode(painelAbertos);
    sim.cenario.painel = Uint8Array.from(`${texto}<!-- diferente -->`, (letra) => letra.charCodeAt(0) & 255);
    sim.avancar(120000);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const aposDiferente = await runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
      estado.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sce_viagens WHERE navio = 'MARCA-LOCAL'").one().n,
    );
    expect(aposDiferente).toBe(0);
  });

  it("mesmo painel que ja deu layout_mudou continua layout_mudou sem ser processado", async () => {
    const sim = criarSimulador(INICIO);
    const texto = new TextDecoder("latin1").decode(painelAbertos);
    const inicio = texto.indexOf('<div style="background');
    const fim = texto.lastIndexOf("</div>");
    const gigante = texto.slice(0, inicio) + texto.slice(inicio, fim).repeat(70) + texto.slice(fim);
    sim.cenario.painel = Uint8Array.from(gigante, (letra) => letra.charCodeAt(0) & 255);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("layout_mudou");
    const primeiro = await runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
      estado.storage.sql
        .exec<{ hash_painel: string; resultado_painel: string }>("SELECT hash_painel, resultado_painel FROM sce_estado")
        .one(),
    );
    expect(primeiro.resultado_painel).toBe("layout_mudou");
    sim.avancar(120000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("layout_mudou");
    const segundo = await runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
      estado.storage.sql
        .exec<{ hash_painel: string; resultado_painel: string }>("SELECT hash_painel, resultado_painel FROM sce_estado")
        .one(),
    );
    expect(segundo).toEqual(primeiro);
    expect(logs.join("\n")).toContain("layout_mudou");
  });

  it("fila de detalhe: sem detalhe, depois realizado mudado, depois lida ha mais de 30 minutos, e nunca a recente sem mudanca", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const agoraMs = sim.agora();
    await runInDurableObject(destino(), (instancia: Armazenamento, estado) => {
      const sql = estado.storage.sql;
      const ids = sql
        .exec<{ viagem: string }>("SELECT viagem FROM sce_viagens WHERE estado = 'aberta' ORDER BY viagem LIMIT 3")
        .toArray()
        .map((linha) => linha.viagem);
      const [nova, mudada, velha] = ids as [string, string, string];
      const lidaAgora = (): void => {
        sql.exec(
          "UPDATE sce_viagens SET detalhe_lido_em = ?, det_real_un = real_un, det_real_kg = real_kg, det_ult_req = ultima_requisicao",
          agoraMs,
        );
      };
      lidaAgora();
      expect(instancia.proximoDetalhe(agoraMs, true)).toBeNull();
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs - 31 * 60000, velha);
      sql.exec("UPDATE sce_viagens SET det_real_un = IFNULL(real_un, 0) + 7 WHERE viagem = ?", mudada);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = NULL WHERE viagem = ?", nova);
      expect(instancia.proximoDetalhe(agoraMs, true)?.viagem).toBe(nova);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs, nova);
      expect(instancia.proximoDetalhe(agoraMs, true)?.viagem).toBe(mudada);
      sql.exec("UPDATE sce_viagens SET det_real_un = real_un WHERE viagem = ?", mudada);
      sql.exec("UPDATE sce_viagens SET det_ult_req = 'OUTRO' WHERE viagem = ?", mudada);
      expect(instancia.proximoDetalhe(agoraMs, true)?.viagem).toBe(mudada);
      sql.exec("UPDATE sce_viagens SET det_ult_req = ultima_requisicao WHERE viagem = ?", mudada);
      expect(instancia.proximoDetalhe(agoraMs, true)?.viagem).toBe(velha);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs, velha);
      expect(instancia.proximoDetalhe(agoraMs, true)).toBeNull();
      expect(instancia.proximoDetalhe(agoraMs + 29 * 60000, true)).toBeNull();
      expect(instancia.proximoDetalhe(agoraMs + 31 * 60000, true)).not.toBeNull();
    });
  });

  it("POST de login com 500 bloqueia novo envio por 30 minutos", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDoPost = () => new Response("erro", { status: 500 });
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    for (let indice = 0; indice < 10; indice += 1) {
      sim.avancar(120000);
      sim.zerar();
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(0);
    }
    sim.avancar(15 * 60000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(1);
  });

  it("POST de login que falha na rede bloqueia novo envio por 30 minutos", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.respostaDe = (registro) => {
      if (registro.metodo === "POST") {
        throw new Error("queda");
      }
      return null;
    };
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    sim.avancar(120000);
    sim.zerar();
    sim.cenario.respostaDe = null;
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(0);
    sim.avancar(31 * 60000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.filter((registro) => registro.metodo === "POST")).toHaveLength(1);
  });

  it("sentinelas de usuario, senha, cookie, token e corpos nunca chegam a log, estado nem resposta", async () => {
    const cenario = cenarioPadrao();
    cenario.cookieDaSessao = "SENTINELACOOKIE";
    cenario.tokenDoFormulario = "SENTINELACSRF";
    cenario.corpoDoLogin = '{"redirInfo":{"url":"menu"},"extra":"SENTINELACORPOLOGIN"}';
    const texto = new TextDecoder("latin1").decode(painelAbertos);
    cenario.painel = Uint8Array.from(`${texto}<!-- SENTINELACORPOPAINEL -->`, (letra) => letra.charCodeAt(0) & 255);
    const sim = criarSimulador(INICIO, cenario);
    const credenciais = { usuario: "SENTINELAUSUARIO", senha: "SENTINELASENHA" };
    expect(await executarColeta(destino(), credenciais, sim.deps)).toBe("ok");
    const envio = sim.registros.find((registro) => registro.metodo === "POST");
    expect(envio?.corpo).toContain("SENTINELAUSUARIO");
    expect(envio?.corpo).toContain("SENTINELASENHA");
    expect(envio?.corpo).toContain("SENTINELACSRF");
    sim.cenario.sessaoValida = false;
    sim.cenario.respostaDe = (registro) =>
      registro.caminho.startsWith("/PainelViagem/")
        ? new Response("SENTINELACORPOERRO", { status: 500, headers: { "X-Sentinela": "SENTINELACABECALHO" } })
        : null;
    sim.avancar(120000);
    expect(await executarColeta(destino(), credenciais, sim.deps)).toBe("falhou");
    const estado = await runInDurableObject(destino(), (_instancia: Armazenamento, armazenamento) => {
      const sql = armazenamento.storage.sql;
      const sceEstado = sql
        .exec("SELECT id, login_bloqueado_ate, hash_painel, resultado_painel, corpo, sujo, lido_em, verificado_em, fonte FROM sce_estado")
        .toArray();
      const viagens = sql.exec("SELECT * FROM sce_viagens").toArray();
      const cookie = sql.exec<{ cookie: string | null }>("SELECT cookie FROM sce_estado").one().cookie;
      return { texto: JSON.stringify({ sceEstado, viagens }), cookie };
    });
    expect(estado.cookie).toBe("SENTINELACOOKIE");
    const sessao = await entrar(ambiente, "ney", SENHA_NEY);
    const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(sessao) }));
    const bruto = await resposta.text();
    for (const saida of [logs.join("\n"), estado.texto, bruto]) {
      expect(saida).not.toContain("SENTINELA");
    }
    for (const motivo of ["rede", "http_status", "login_recusado", "tempo_esgotado", "erro_interno"] as const) {
      expect(new FalhaSce(motivo, "ciclo", 500).message).toBe(motivo);
    }
  });

  it("excecao no cron vira erro_interno sem mensagem", async () => {
    const quebrado = {
      ...ambiente,
      ARMAZENAMENTO: {
        idFromName: () => {
          throw new Error("SENTINELA-DA-EXCECAO");
        },
        get: () => {
          throw new Error("SENTINELA-DA-EXCECAO");
        },
      },
    } as unknown as Ambiente;
    await worker.scheduled({} as ScheduledController, quebrado);
    const todo = logs.join("\n");
    expect(todo).toContain("erro_interno");
    expect(todo).not.toContain("SENTINELA");
  });
});

describe("migracao e API", () => {
  it("descarta so as tabelas antigas e preserva revogadas, tentativas e acessos", async () => {
    const stub = destino();
    await runInDurableObject(stub, (_instancia: Armazenamento, estado) => {
      const sql = estado.storage.sql;
      sql.exec("DROP TABLE IF EXISTS sce_viagens");
      sql.exec("DROP TABLE IF EXISTS sce_estado");
      sql.exec("CREATE TABLE coleta_fontes (nome TEXT PRIMARY KEY, valor TEXT)");
      sql.exec("CREATE TABLE coleta_estado (id INTEGER PRIMARY KEY, valor TEXT)");
      sql.exec("INSERT INTO revogadas (id, expira_em) VALUES ('sessao-antiga', 99999999999999)");
      sql.exec("INSERT INTO tentativas (nome, falhas, expira_em) VALUES ('ney', 2, 99999999999999)");
      sql.exec("INSERT INTO acessos (em, usuario, resultado) VALUES (1, 'ney', 'sucesso')");
      prepararEsquema(sql);
      const tabelas = sql
        .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
        .toArray()
        .map((linha) => linha.name);
      expect(tabelas).not.toContain("coleta_fontes");
      expect(tabelas).not.toContain("coleta_estado");
      expect(tabelas).toContain("sce_estado");
      expect(tabelas).toContain("sce_viagens");
      expect(sql.exec("SELECT COUNT(*) AS n FROM revogadas WHERE id = 'sessao-antiga'").one()["n"]).toBe(1);
      expect(sql.exec("SELECT COUNT(*) AS n FROM tentativas").one()["n"]).toBe(1);
      expect(sql.exec("SELECT COUNT(*) AS n FROM acessos").one()["n"]).toBe(1);
    });
  });

  it("sessao revogada continua dando 401 depois da migracao", async () => {
    const cookie = await cookieAssinado("ney", Date.now());
    const antes = await chamar(ambiente, pedido("/api/sessao", { cabecalhos: comCookie(cookie) }));
    expect(antes.status).toBe(200);
    const sair = await chamar(
      ambiente,
      pedido("/api/logout", { metodo: "POST", cabecalhos: comCookie(cookie), corpo: "" }),
    );
    expect(sair.status).toBe(204);
    await runInDurableObject(destino(), (_instancia: Armazenamento, estado) => {
      prepararEsquema(estado.storage.sql);
    });
    const depois = await chamar(ambiente, pedido("/api/sessao", { cabecalhos: comCookie(cookie) }));
    expect(depois.status).toBe(401);
  });

  it("/api/agora sem sessao da 401 e com sessao nao expoe cookie, usuario nem URL do SCE", async () => {
    const semSessao = await chamar(ambiente, pedido("/api/agora"));
    expect(semSessao.status).toBe(401);
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const cookie = await entrar(ambiente, "ney", SENHA_NEY);
    const resposta = await chamar(ambiente, pedido("/api/agora", { cabecalhos: comCookie(cookie) }));
    const bruto = await resposta.text();
    expect(resposta.status).toBe(200);
    for (const proibido of ["PHPSESSID", "autenticada-1", CREDENCIAIS.usuario, CREDENCIAIS.senha, "containersol", "http"]) {
      expect(bruto).not.toContain(proibido);
    }
    expect(Object.keys(JSON.parse(bruto) as object)).toEqual([
      "versao",
      "lido_em",
      "verificado_em",
      "fonte",
      "resumo",
      "operacoes",
    ]);
  });
});
