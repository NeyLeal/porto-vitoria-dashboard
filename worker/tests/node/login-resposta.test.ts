import { describe, expect, it } from "vitest";
import { analisarRespostaDoLogin, diagnosticoVazio, entrar } from "../../src/coleta/login.ts";
import { ClienteSce } from "../../src/coleta/rede.ts";
import type { DependenciasDeRede } from "../../src/coleta/rede.ts";
import { Registro } from "../../src/registro.ts";

const FORMULARIO =
  '<form><input type="hidden" name="csrf_token" value="tok_ABC-1234567890"><input type="hidden" name="script_case_init" value="4321"></form>';

const RECUSA_REAL =
  "+:var res = '{\\\"result\\\":\\\"ERROR\\\",\\\"errList\\\":[{\\\"fldName\\\":\\\"geral_Login\\\",\\\"msgText\\\":\\\"TPA n\\u00e3o encontrado! Senha ou Matricula Inv\\u00e1lido!\\\",\\\"numLinha\\\":\\\"\\\"}],\\\"ajaxAlert\\\":{},\\\"ajaxMessage\\\":{},\\\"htmOutput\\\":\\\"\\\"}'; res;";

function envelope(json: string): string {
  return `+:var res = '${json.replaceAll("\\", "\\\\").replaceAll("'", "\\'").replaceAll('"', '\\"')}'; res;`;
}

function medir(texto: string): number {
  const antes = performance.now();
  analisarRespostaDoLogin(texto);
  return performance.now() - antes;
}

describe("analisarRespostaDoLogin", () => {
  it("le a recusa real do SCE com envelope, escapes e acentos", () => {
    expect(analisarRespostaDoLogin(RECUSA_REAL)).toMatchObject({
      json: true,
      resultado: "ERROR",
      erros: 1,
      mensagem: "TPA não encontrado! Senha ou Matricula Inválido!",
      aceito: false,
    });
  });

  it("aceita envelope com redirInfo objeto nao vazio", () => {
    const resposta = analisarRespostaDoLogin(envelope('{"result":"OK","redirInfo":{"action":"menu"}}'));
    expect(resposta).toMatchObject({ json: true, redirInfo: true, aceito: true });
  });

  it("aceita envelope com result OK e sem errList", () => {
    expect(analisarRespostaDoLogin(envelope('{"result":"OK"}'))).toMatchObject({ aceito: true, redirInfo: false });
  });

  it("aceita envelope sem o prefixo opcional e com espacos nas pontas", () => {
    const texto = `  ${envelope('{"result":"OK"}').slice(2)}  `;
    expect(analisarRespostaDoLogin(texto)).toMatchObject({ json: true, aceito: true });
  });

  it("segue aceitando JSON puro sem envelope", () => {
    expect(analisarRespostaDoLogin('{"redirInfo":{"action":"menu"}}')).toMatchObject({ json: true, aceito: true });
  });

  it("lixo e HTML nao sao lidos", () => {
    for (const texto of ["", "texto", "<html>erro</html>", "{quebrado", "[1]", 'lixo {"redirInfo":"x"} lixo']) {
      expect(analisarRespostaDoLogin(texto)).toMatchObject({ json: false, aceito: false });
    }
  });

  it("desfaz escape de aspas simples e de barra no meio do texto", () => {
    const texto = envelope('{"result":"ERROR","errList":[{"msgText":"a\'b\\\\c"}]}');
    expect(analisarRespostaDoLogin(texto).mensagem).toBe("a'b\\c");
  });

  it("mais de 64 KB nao e lido", () => {
    const grande = `${envelope('{"result":"OK"}')}${" ".repeat(64 * 1024)}`;
    expect(analisarRespostaDoLogin(grande).json).toBe(false);
  });

  it("escapes invalidos, barra final e sobra depois do envelope nao sao lidos", () => {
    const base = "var res = '";
    for (const corpo of ['{\\u12}', '{\\x41}', "{abc\\", "{\\q}", "{ ' }"]) {
      expect(analisarRespostaDoLogin(`${base}${corpo}'; res;`).json).toBe(false);
    }
    expect(analisarRespostaDoLogin(`<script>${envelope('{"result":"OK"}')}</script>`).json).toBe(false);
    expect(analisarRespostaDoLogin(`${envelope('{"result":"OK"}')} alert(1)`).json).toBe(false);
    expect(analisarRespostaDoLogin(`x${envelope('{"result":"OK"}')}`).json).toBe(false);
  });

  it("64 KB de barras e de aspas terminam em menos de 250 ms", () => {
    const limite = 64 * 1024 - 20;
    expect(medir(`var res = '${"\\\\".repeat(limite / 2)}'; res;`)).toBeLessThan(250);
    expect(medir(`var res = '${"'".repeat(limite)}'; res;`)).toBeLessThan(250);
  });

  it("troca sequencias de 4 ou mais digitos, corta em 120 e tira controles, bidi e sinais de HTML", () => {
    const longa = "a".repeat(200);
    const texto = envelope(
      JSON.stringify({ result: "ERROR", errList: [{ msgText: `Matricula 123456 e 12 <b>x</b>‮\n${longa}` }] }),
    );
    const mensagem = analisarRespostaDoLogin(texto).mensagem ?? "";
    expect(mensagem.startsWith("Matricula # e 12  b x /b ")).toBe(true);
    expect(mensagem.length).toBe(120);
    expect(mensagem).not.toMatch(/[<>‮\n]/u);
  });

  it("troca o usuario, sem diferenciar maiusculas, antes dos digitos", () => {
    const texto = envelope(JSON.stringify({ result: "ERROR", errList: [{ msgText: "TPA Fulano.99 nao existe, FULANO.99" }] }));
    expect(analisarRespostaDoLogin(texto, "fulano.99").mensagem).toBe("TPA # nao existe, #");
  });

  it("mensagem so sai com resultado ERROR", () => {
    const texto = envelope('{"result":"OK","errList":[{"msgText":"x"}]}');
    expect(analisarRespostaDoLogin(texto)).toMatchObject({ mensagem: null, erros: 1, aceito: false });
  });

  it("chaves limitadas a 20 nomes validos e resultado fora do padrao vira null", () => {
    const objeto: Record<string, unknown> = { result: "erro-1", "chave invalida": 1, c1: 2 };
    for (let indice = 0; indice < 40; indice += 1) {
      objeto[`k${"a".repeat(indice + 1)}`] = 1;
    }
    const resposta = analisarRespostaDoLogin(envelope(JSON.stringify(objeto)));
    expect(resposta.resultado).toBeNull();
    expect(resposta.chaves.length).toBeLessThanOrEqual(20);
    expect(resposta.chaves.every((chave) => /^[A-Za-z_]{1,32}$/.test(chave))).toBe(true);
  });
});

describe("decisao do login com cliente falso", () => {
  const credenciais = { usuario: "usuario-teste", senha: "senha-teste-1" };

  function servidor(corpo: string, cookie = true) {
    const deps: DependenciasDeRede = {
      buscar: (_url, init) => {
        if ((init.method ?? "GET") === "GET") {
          const resposta = new Response(FORMULARIO, { status: 200 });
          if (cookie) {
            resposta.headers.append("Set-Cookie", "PHPSESSID=sess1; path=/");
          }
          return Promise.resolve(resposta);
        }
        return Promise.resolve(new Response(corpo, { status: 200 }));
      },
      pausa: () => Promise.resolve(),
      relogio: () => 1000000,
      timeoutMs: 2000,
    };
    return deps;
  }

  it("result ERROR ou errList nao vazio vira login_recusado", async () => {
    for (const corpo of [RECUSA_REAL, envelope('{"result":"OK","errList":[{"msgText":"x"}]}')]) {
      await expect(entrar(new ClienteSce(servidor(corpo), null), credenciais, 1)).rejects.toMatchObject({
        motivo: "login_recusado",
        etapa: "login_envio",
      });
    }
  });

  it("redirInfo nao vazio ou result diferente de ERROR sem errList segue para o painel", async () => {
    for (const corpo of [envelope('{"redirInfo":{"a":1}}'), envelope('{"result":"OK"}')]) {
      const cliente = new ClienteSce(servidor(corpo), null);
      await entrar(cliente, credenciais, 1);
      expect(cliente.cookie).toBe("sess1");
    }
  });

  it("aceito sem PHPSESSID recebido vira login_recusado", async () => {
    await expect(
      entrar(new ClienteSce(servidor(envelope('{"redirInfo":{"a":1}}'), false), null), credenciais, 1),
    ).rejects.toMatchObject({ motivo: "login_recusado" });
  });

  it("resposta ilegivel vira layout_mudou em login_envio com campo resposta_login", async () => {
    await expect(
      entrar(new ClienteSce(servidor("<html>x</html>"), null), credenciais, 1),
    ).rejects.toMatchObject({ motivo: "layout_mudou", etapa: "login_envio", campo: "resposta_login" });
  });

  function linhaDoLog(diagnostico: ReturnType<typeof diagnosticoVazio>): string {
    const linhas: string[] = [];
    const original = console.log;
    console.log = (texto: string) => {
      linhas.push(texto);
    };
    try {
      new Registro("0a1b2c3d").login(diagnostico, null);
    } finally {
      console.log = original;
    }
    return linhas.join("\n");
  }

  const PROIBIDOS = [
    "usuario-teste",
    "senha-teste-1",
    "tok_ABC",
    "sess1",
    "SENTINELAREDIR",
    "SENTINELAHTM",
    "998877",
    "<",
    "\u202e",
  ];

  it("o diagnostico guarda resultado, erros e mensagem, e o log nao traz segredos nem o resto da resposta", async () => {
    const corpo = envelope(
      '{"result":"ERROR","htmOutput":"SENTINELAHTM","errList":[{"msgText":"TPA usuario-teste 998877 <script>\\u202e\\nfim"}]}',
    );
    const diagnostico = diagnosticoVazio();
    await expect(
      entrar(new ClienteSce(servidor(corpo), null), credenciais, 1, undefined, diagnostico),
    ).rejects.toMatchObject({ motivo: "login_recusado" });
    const texto = linhaDoLog(diagnostico);
    const linha = JSON.parse(texto) as Record<string, unknown>;
    expect(linha).toMatchObject({ resultado: "ERROR", erros: 1 });
    expect(linha["mensagem_sce"]).toBe("TPA # #  script  fim");
    for (const proibido of PROIBIDOS) {
      expect(texto).not.toContain(proibido);
    }
  });

  it("login aceito registra as chaves, sem mensagem e sem o valor de redirInfo", async () => {
    const corpo = envelope(JSON.stringify({ result: "OK", redirInfo: { url: "SENTINELAREDIR" }, htmOutput: "SENTINELAHTM" }));
    const diagnostico = diagnosticoVazio();
    await entrar(new ClienteSce(servidor(corpo), null), credenciais, 1, undefined, diagnostico);
    const texto = linhaDoLog(diagnostico);
    expect(JSON.parse(texto) as unknown).toMatchObject({
      resultado: "OK",
      mensagem_sce: null,
      chaves: ["result", "redirInfo", "htmOutput"],
    });
    for (const proibido of PROIBIDOS) {
      expect(texto).not.toContain(proibido);
    }
  });

  it("mensagem_sce nao sai quando o resultado nao e ERROR", () => {
    const linhas: string[] = [];
    const original = console.log;
    console.log = (texto: string) => {
      linhas.push(texto);
    };
    try {
      new Registro("0a1b2c3d").login(
        { ...diagnosticoVazio(), resultado: "OK", erros: 5000, chaves: ["a", "b c"], mensagem: "texto" },
        null,
      );
    } finally {
      console.log = original;
    }
    expect(JSON.parse(linhas.join("")) as unknown).toMatchObject({ mensagem_sce: null, erros: 1000, chaves: ["a"] });
  });
});
