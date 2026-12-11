import { reset, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ambiente } from "../../src/ambiente.ts";
import { Armazenamento } from "../../src/armazenamento.ts";
import { executarColeta } from "../../src/coleta/coletor.ts";
import { CAMPOS_POR_EVENTO } from "../../src/registro.ts";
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
import { PAGINA_FORMULARIO_F1, PAGINA_NAO_AUTORIZADO, cenarioPadrao, criarSimulador, emLatin1 } from "./sce.ts";
import type { Simulador } from "./sce.ts";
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
  motivo: string | null;
  falhas_seguidas: number;
  intervalo_coleta_s: number;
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
  it("primeiro ciclo faz login, le o painel e respeita o limite de dezesseis requisicoes com meio segundo entre elas", async () => {
    const sim = criarSimulador(INICIO);
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("ok");
    expect(sim.registros.slice(0, 3).map((registro) => `${registro.metodo} ${registro.caminho.split("?")[0] ?? ""}`)).toEqual([
      "GET /Login/",
      "POST /Login/",
      "GET /PainelViagem/PainelViagem.php",
    ]);
    expect(sim.registros.length).toBeLessThanOrEqual(16);
    expect(sim.esperas.every((espera) => espera >= 500)).toBe(true);
    const corpo = await agora();
    expect(corpo.versao).toBe(3);
    expect(corpo.fonte).toBe("ok");
    expect(corpo.operacoes).toHaveLength(14);
    expect(Object.keys(corpo)).toEqual([
      "versao",
      "lido_em",
      "verificado_em",
      "fonte",
      "motivo",
      "falhas_seguidas",
      "intervalo_coleta_s",
      "resumo",
      "operacoes",
    ]);
    expect(corpo.motivo).toBeNull();
    expect(corpo.falhas_seguidas).toBe(0);
    expect(corpo.intervalo_coleta_s).toBe(60);
  });

  it("nunca passa de dezesseis requisicoes por execucao e usa o cookie so no SCE", async () => {
    const sim = criarSimulador(INICIO);
    for (let indice = 0; indice < 6; indice += 1) {
      sim.zerar();
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(sim.registros.length).toBeLessThanOrEqual(16);
      expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(
        true,
      );
      sim.avancar(60000);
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
    sim.avancar(11 * 60000);
    const status = await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(status).toBe("ok");
    expect(sim.registros.slice(0, 4).map((registro) => registro.metodo)).toEqual(["GET", "GET", "POST", "GET"]);
    expect(posts(sim)).toBe(1);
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
    const inicio = texto.indexOf("<div style='background");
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
    const primeira = /data-viagem='(\d+)'/.exec(aberto)?.[1] ?? "";
    const semPrimeira = aberto.replace(`data-viagem='${primeira}'`, "data-viagem='1'");
    const parcial = Uint8Array.from(
      semPrimeira.replace(/<div[^>]*data-viagem='1'[\s\S]*?<\/div>\s*<\/div>/, ""),
      (letra) => letra.charCodeAt(0) & 255,
    );
    sim.cenario.painel = parcial;
    const encerrada = new TextDecoder("latin1").decode(sim.cenario.encerrados);
    const idEncerrada = /data-viagem='(\d+)'/.exec(encerrada)?.[1] ?? "";
    sim.cenario.encerrados = Uint8Array.from(
      encerrada.replace(`data-viagem='${idEncerrada}'`, `data-viagem='${primeira}'`),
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
      const permitidas = CAMPOS_POR_EVENTO[objeto["evento"] as keyof typeof CAMPOS_POR_EVENTO];
      expect(Object.keys(objeto)).toEqual([...permitidas]);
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
    const inicio = texto.indexOf("<div style='background");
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

  it("fila de detalhe: sem detalhe, depois realizado mudado, depois lida ha mais de 10 minutos, e nunca a recente sem mudanca", async () => {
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
      const dono = "dono-do-teste";
      instancia.iniciarCiclo(agoraMs + 10 * 60000, dono);
      const lidaAgora = (): void => {
        sql.exec(
          "UPDATE sce_viagens SET detalhe_lido_em = ?, det_real_un = real_un, det_real_kg = real_kg, det_ult_req = ultima_requisicao",
          agoraMs,
        );
      };
      lidaAgora();
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])).toBeNull();
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs - 11 * 60000, velha);
      sql.exec("UPDATE sce_viagens SET det_real_un = IFNULL(real_un, 0) + 7 WHERE viagem = ?", mudada);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = NULL WHERE viagem = ?", nova);
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])?.viagem).toBe(nova);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs, nova);
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])?.viagem).toBe(mudada);
      sql.exec("UPDATE sce_viagens SET det_real_un = real_un WHERE viagem = ?", mudada);
      sql.exec("UPDATE sce_viagens SET det_ult_req = 'OUTRO' WHERE viagem = ?", mudada);
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])?.viagem).toBe(mudada);
      sql.exec("UPDATE sce_viagens SET det_ult_req = ultima_requisicao WHERE viagem = ?", mudada);
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])?.viagem).toBe(velha);
      sql.exec("UPDATE sce_viagens SET detalhe_lido_em = ? WHERE viagem = ?", agoraMs, velha);
      expect(instancia.proximoDetalhe(dono, agoraMs, true, [])).toBeNull();
      expect(instancia.proximoDetalhe(dono, agoraMs + 9 * 60000, true, [])).toBeNull();
      expect(instancia.proximoDetalhe(dono, agoraMs + 11 * 60000, true, [])).not.toBeNull();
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
    cenario.tokenDoFormulario = "SENTINELACSRF".padEnd(20, "X");
    cenario.corpoDoLogin = '{"redirInfo":{"url":"menu"},"extra":"SENTINELACORPOLOGIN"}';
    const texto = new TextDecoder("latin1").decode(painelAbertos);
    cenario.painel = Uint8Array.from(`${texto}<!-- SENTINELACORPOPAINEL -->`, (letra) => letra.charCodeAt(0) & 255);
    const sim = criarSimulador(INICIO, cenario);
    const credenciais = { usuario: "SENTINELAUSUARIO", senha: "SENTINELASENHA" };
    expect(await executarColeta(destino(), credenciais, sim.deps)).toBe("ok");
    const envio = sim.registros.find((registro) => registro.metodo === "POST");
    expect(envio?.corpo).toContain("SENTINELAUSUARIO");
    expect(envio?.corpo).toContain("SENTINELASENHA");
    expect(envio?.corpo).toContain("SENTINELACSRF".padEnd(20, "X"));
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

  async function cookieGuardado(): Promise<string | null> {
    return runInDurableObject(destino(), (_instancia: Armazenamento, estado) =>
      estado.storage.sql.exec<{ cookie: string | null }>("SELECT cookie FROM sce_estado").one().cookie,
    );
  }

  function posts(sim: Simulador): number {
    return sim.registros.filter((registro) => registro.metodo === "POST").length;
  }

  function registrosDeLogin(): Record<string, unknown>[] {
    return logs.map((linha) => JSON.parse(linha) as Record<string, unknown>).filter((objeto) => objeto["evento"] === "login");
  }

  function motivos(): unknown[] {
    return logs.map((linha) => (JSON.parse(linha) as Record<string, unknown>)["motivo"]);
  }

  it("pagina 200 com Usuario nao autorizado refaz o login uma unica vez dentro do limite de requisicoes", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.sessaoValida = false;
    sim.cenario.semSessaoComo = "nao_autorizado";
    sim.zerar();
    sim.avancar(11 * 60000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(sim.registros.slice(0, 4).map((registro) => `${registro.metodo} ${registro.caminho.split("?")[0] ?? ""}`)).toEqual([
      "GET /PainelViagem/PainelViagem.php",
      "GET /Login/",
      "POST /Login/",
      "GET /PainelViagem/PainelViagem.php",
    ]);
    expect(await cookieGuardado()).toBe("autenticada-1");
    expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(true);
  });

  it("formulario F1 de login em pagina 200 tambem e sessao invalida e o action nunca vira destino", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.sessaoValida = false;
    sim.cenario.semSessaoComo = "formulario_f1";
    sim.zerar();
    sim.avancar(11 * 60000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(posts(sim)).toBe(1);
    expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(true);
    expect(sim.registros.filter((registro) => registro.caminho.startsWith("/Login/"))).toHaveLength(2);
  });

  it("login aceito sem sessao de verdade: sem_sessao, cookie apagado e um unico envio de senha em tres execucoes", async () => {
    const cenario = cenarioPadrao();
    cenario.loginNaoCriaSessao = true;
    cenario.semSessaoComo = "nao_autorizado";
    const sim = criarSimulador(INICIO, cenario);
    let total = 0;
    for (let indice = 0; indice < 3; indice += 1) {
      sim.zerar();
      expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
      total += posts(sim);
      sim.avancar(120000);
    }
    expect(total).toBe(1);
    expect(motivos()).toContain("sem_sessao");
    expect(motivos()).not.toContain("layout_mudou");
    expect(await cookieGuardado()).toBeNull();
    sim.avancar(31 * 60000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(posts(sim)).toBe(1);
  });

  it("sessao vencida cujo novo login continua sem sessao nao faz segundo login na mesma execucao", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.sessaoValida = false;
    sim.cenario.loginNaoCriaSessao = true;
    sim.cenario.semSessaoComo = "nao_autorizado";
    sim.zerar();
    sim.avancar(11 * 60000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    expect(posts(sim)).toBe(1);
    expect(sim.registros.length).toBeLessThanOrEqual(16);
    expect(motivos()).toContain("sem_sessao");
    expect(await cookieGuardado()).toBeNull();
    sim.avancar(120000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros).toHaveLength(0);
  });

  it("cartao com o texto Usuario nao autorizado e menu presente nao refaz login nem apaga o cookie", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const texto = new TextDecoder("latin1").decode(painelAbertos).replace("BBC AUSTRIA", "Usuário não autorizado Fseg");
    sim.cenario.painel = emLatin1(texto);
    sim.zerar();
    sim.avancar(120000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(sim.registros.some((registro) => registro.caminho.startsWith("/Login/"))).toBe(false);
    expect(await cookieGuardado()).toBe("autenticada-1");
  });

  it("layout_mudou so com menu presente; sem menu e com formulario de login e sem_sessao", async () => {
    const sim = criarSimulador(INICIO);
    sim.cenario.painel = emLatin1("<html><a class='menuEmAnd'>x</a><div data-viagem='1&x'></div></html>");
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("layout_mudou");
    expect(motivos()).toContain("layout_mudou");
    expect(motivos()).not.toContain("sem_sessao");
    expect(await cookieGuardado()).toBe("autenticada-1");
    logs.length = 0;
    sim.cenario.painel = emLatin1(PAGINA_FORMULARIO_F1);
    sim.avancar(31 * 60000);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
    expect(motivos()).toContain("sem_sessao");
    expect(motivos()).not.toContain("layout_mudou");
  });

  it("500, queda de rede, timeout, pagina grande demais e layout_mudou mantem o cookie guardado com o motivo de cada caso", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const casos: { motivo: string; aplicar: () => void }[] = [
      { motivo: "http_status", aplicar: () => (sim.cenario.respostaDe = (r) => (r.caminho.startsWith("/PainelViagem/") ? new Response("erro", { status: 500 }) : null)) },
      {
        motivo: "rede",
        aplicar: () =>
          (sim.cenario.respostaDe = (r) => {
            if (r.caminho.startsWith("/PainelViagem/")) {
              throw new Error("queda");
            }
            return null;
          }),
      },
      { motivo: "tempo_esgotado", aplicar: () => (sim.cenario.nuncaResponde = (r) => r.caminho.startsWith("/PainelViagem/")) },
      { motivo: "grande_demais", aplicar: () => (sim.cenario.respostaDe = (r) => (r.caminho.startsWith("/PainelViagem/") ? new Response(new Uint8Array(3 * 1024 * 1024), { status: 200 }) : null)) },
      {
        motivo: "layout_mudou",
        aplicar: () =>
          (sim.cenario.respostaDe = (r) => (r.caminho.startsWith("/PainelViagem/") ? new Response(emLatin1("<a class='menuEmAnd'>x</a><div data-viagem='9&'></div>"), { status: 200 }) : null)),
      },
    ];
    for (const caso of casos) {
      sim.cenario.respostaDe = null;
      sim.cenario.nuncaResponde = null;
      caso.aplicar();
      sim.avancar(120000);
      sim.zerar();
      logs.length = 0;
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
      expect(motivos(), caso.motivo).toContain(caso.motivo);
      expect(motivos(), caso.motivo).not.toContain("sem_sessao");
      expect(sim.registros.some((registro) => registro.caminho.startsWith("/Login/")), caso.motivo).toBe(false);
      expect(await cookieGuardado(), caso.motivo).toBe("autenticada-1");
    }
  });

  it("sessao invalida no detalhe apaga o cookie e nao faz login na mesma execucao", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    sim.cenario.respostaDe = (registro) =>
      registro.caminho.startsWith("/PainelViagemSession/") ? new Response(emLatin1(PAGINA_NAO_AUTORIZADO), { status: 200 }) : null;
    sim.avancar(11 * 60000);
    sim.zerar();
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    expect(sim.registros.some((registro) => registro.caminho.startsWith("/PainelViagemSession/"))).toBe(true);
    expect(sim.registros.some((registro) => registro.caminho.startsWith("/Login/"))).toBe(false);
    expect(await cookieGuardado()).toBeNull();
    expect(motivos()).toContain("sem_sessao");
    sim.cenario.respostaDe = null;
    sim.avancar(31 * 60000);
    sim.zerar();
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(posts(sim)).toBe(1);
  });

  it("redirInfo com URL externa nao gera requisicao a outro host e a senha so vai ao SCE", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = '{"redirInfo":"https://evil.example/captura"}';
    const sim = criarSimulador(INICIO, cenario);
    expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("ok");
    expect(sim.registros.every((registro) => registro.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(true);
    const envios = sim.registros.filter((registro) => registro.corpo?.includes(CREDENCIAIS.senha) === true);
    expect(envios.map((registro) => registro.url)).toEqual(["https://sce-es.containersol.com.br/Login/"]);
  });

  it("login sem redirInfo registra login_recusado e nao guarda sessao", async () => {
    for (const corpo of ['{"outro":1}', '{"redirInfo":""}']) {
      await reset();
      logs.length = 0;
      const cenario = cenarioPadrao();
      cenario.corpoDoLogin = corpo;
      const sim = criarSimulador(INICIO, cenario);
      expect(await executarColeta(destino(), CREDENCIAIS, sim.deps)).toBe("falhou");
      expect(motivos()).toContain("login_recusado");
      expect(await cookieGuardado()).toBeNull();
    }
  });

  it("diagnostico do login: um registro com campos fixos e tipados, sem nenhum texto do SCE", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = '{"redirInfo":{"url":"menu"},"extra":"SENTINELACORPOLOGIN"}';
    cenario.cookieDaSessao = "SENTINELACOOKIE";
    cenario.tokenDoFormulario = "SENTINELACSRF".padEnd(20, "X");
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), { usuario: "SENTINELAUSUARIO", senha: "SENTINELASENHA" }, sim.deps);
    const registros = registrosDeLogin();
    expect(registros).toHaveLength(1);
    const registro = registros[0] ?? {};
    expect(Object.keys(registro)).toEqual([
      "evento",
      "execucao",
      "nivel",
      "get_status",
      "post_status",
      "cookie",
      "redir_info",
      "json",
      "tamanho",
      "resultado",
      "erros",
      "chaves",
      "mensagem_sce",
      "menu",
    ]);
    expect(registro).toMatchObject({ get_status: 200, post_status: 200, cookie: true, redir_info: true, json: true, menu: true });
    expect(typeof registro["tamanho"]).toBe("number");
    expect(registro["tamanho"]).toBe(cenario.corpoDoLogin.length);
    expect(logs.join("\n")).not.toContain("SENTINELA");
  });

  it("diagnostico do login recusado marca redir_info falso e menu nulo", async () => {
    const cenario = cenarioPadrao();
    cenario.corpoDoLogin = "<html>SENTINELACORPO</html>";
    const sim = criarSimulador(INICIO, cenario);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    const registros = registrosDeLogin();
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({ get_status: 200, post_status: 200, redir_info: false, json: false, menu: null });
    expect(logs.join("\n")).not.toContain("SENTINELACORPO");
  });

  it("amostras reais: nomes de pessoas, matriculas, C/M e Fiscal nunca chegam a saida nem ao estado", async () => {
    const sim = criarSimulador(INICIO);
    await executarColeta(destino(), CREDENCIAIS, sim.deps);
    for (let indice = 0; indice < 6; indice += 1) {
      sim.avancar(120000);
      await executarColeta(destino(), CREDENCIAIS, sim.deps);
    }
    const bruto = JSON.stringify(await agora());
    const estado = await runInDurableObject(destino(), (_instancia: Armazenamento, armazenamento) =>
      JSON.stringify(armazenamento.storage.sql.exec("SELECT * FROM sce_viagens").toArray()),
    );
    for (const saida of [bruto, estado, logs.join("\n")]) {
      expect(saida).not.toMatch(/NOME|C\/M|Fiscal|ctercorpon/);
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
      "motivo",
      "falhas_seguidas",
      "intervalo_coleta_s",
      "resumo",
      "operacoes",
    ]);
  });
});
