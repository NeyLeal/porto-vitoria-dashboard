import { describe, expect, it } from "vitest";
import {
  analisarFormulario,
  codificarLatin1,
  corpoDoLogin,
  credenciaisCodificaveis,
  diagnosticoVazio,
  entrar,
  loginAceito,
} from "../../src/coleta/login.ts";
import { ClienteSce, MAXIMO_REQUISICOES, sessaoDosCabecalhos } from "../../src/coleta/rede.ts";
import type { DependenciasDeRede } from "../../src/coleta/rede.ts";
import { caminhoDaViagem, origemConfere, csrfValido, inicioScriptValido, viagemValida } from "../../src/coleta/sce.ts";
import { FalhaSce } from "../../src/coleta/tipos.ts";

const FORMULARIO =
  '<form><input type="hidden" name="csrf_token" value="tok_ABC-1234567890"><input type="hidden" name="script_case_init" value="4321"><input type="hidden" name="nmgp_url_saida" value=""><input type="hidden" name="nmgp_num_form" value="7"></form>';

interface Chamada {
  url: string;
  metodo: string;
  cookie: string | null;
  corpo: string | null;
}

function ambiente(resposta: (chamada: Chamada, indice: number) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const esperas: number[] = [];
  let agora = 1000000;
  const deps: DependenciasDeRede = {
    buscar: async (url, init) => {
      const cabecalhos = new Headers(init.headers);
      const chamada: Chamada = {
        url,
        metodo: init.method ?? "GET",
        cookie: cabecalhos.get("Cookie"),
        corpo: typeof init.body === "string" ? init.body : null,
      };
      chamadas.push(chamada);
      return resposta(chamada, chamadas.length - 1);
    },
    pausa: (milissegundos) => {
      esperas.push(milissegundos);
      agora += milissegundos;
      return Promise.resolve();
    },
    relogio: () => agora,
    timeoutMs: 2000,
  };
  return { deps, chamadas, esperas };
}

function ok(corpo: string | Uint8Array<ArrayBuffer>, cabecalhos: [string, string][] = []): Response {
  const resposta = new Response(corpo, { status: 200 });
  for (const [nome, valor] of cabecalhos) {
    resposta.headers.append(nome, valor);
  }
  return resposta;
}

function redireciona(destino: string, status = 302): Response {
  return new Response(null, { status, headers: { Location: destino } });
}

describe("codificacao do corpo de login", () => {
  it("codifica campo a campo em ISO-8859-1", () => {
    expect(codificarLatin1("a&b=c+d%e f")).toBe("a%26b%3Dc%2Bd%25e%20f");
    expect(codificarLatin1("ação")).toBe("a%E7%E3o");
    expect(codificarLatin1("A-z_0.9~")).toBe("A-z_0.9~");
  });

  it("recusa caracteres acima de U+00FF", () => {
    expect(() => codificarLatin1("senha😀")).toThrow(FalhaSce);
    expect(() => codificarLatin1("Ł")).toThrow(FalhaSce);
    expect(credenciaisCodificaveis({ usuario: "ok", senha: "ção" })).toBe(true);
    expect(credenciaisCodificaveis({ usuario: "ok", senha: "😀" })).toBe(false);
    expect(credenciaisCodificaveis({ usuario: "Ł", senha: "x" })).toBe(false);
  });

  it("monta rsargs na ordem do formulario e nao deixa a senha escapar do campo", () => {
    const formulario = analisarFormulario(FORMULARIO);
    const corpo = corpoDoLogin({ usuario: "u&rsargs[]=x", senha: "a&b=c+d%e f" }, formulario, 1234);
    expect(corpo).toBe(
      "rs=ajax_Login_submit_form&rst=&rsrnd=1234&rsargs[]=u%26rsargs%5B%5D%3Dx&rsargs[]=a%26b%3Dc%2Bd%25e%20f&rsargs[]=&rsargs[]=1&rsargs[]=&rsargs[]=alterar&rsargs[]=&rsargs[]=7&rsargs[]=&rsargs[]=4321&rsargs[]=tok_ABC-1234567890",
    );
    expect(corpo.split("&rsargs[]=")).toHaveLength(12);
  });

  it("codifica o csrf no corpo sem deixar separadores ou quebras de linha escaparem", () => {
    const html = `<input name="csrf_token" value="abcdefghijkl&usuario=x&%0d%0a"><input name="script_case_init" value="4321">`;
    const corpo = corpoDoLogin({ usuario: "u", senha: "s" }, analisarFormulario(html), 1);
    expect(corpo.endsWith("&rsargs[]=abcdefghijkl%26usuario%3Dx%26%250d%250a")).toBe(true);
    expect(corpo.split("&rsargs[]=")).toHaveLength(12);
    expect(corpo).not.toMatch(/[\r\n ]/);
  });
});

describe("formulario de login", () => {
  it("le csrf_token e script_case_init", () => {
    expect(analisarFormulario(FORMULARIO)).toMatchObject({ csrf: "tok_ABC-1234567890", inicioScript: "4321" });
  });

  it("recusa csrf com aspas, espaco, separadores de corpo, controle ou fora de 16 a 256 caracteres", () => {
    const base = "abcdefghijklmnop";
    const ruins = [
      `${base}"x`,
      `${base} x`,
      `${base}\u0001`,
      `${base}\u007f`,
      `${base}é`,
      "x".repeat(15),
      "x".repeat(257),
      "",
    ];
    for (const ruim of ruins) {
      const html = `<input name="csrf_token" value='${ruim}'><input name="script_case_init" value="1">`;
      expect(() => analisarFormulario(html)).toThrow(FalhaSce);
    }
    expect(() => analisarFormulario(FORMULARIO.replace("script_case_init", "outro"))).toThrow(FalhaSce);
    expect(csrfValido("x".repeat(16))).toBe(true);
    expect(csrfValido("x".repeat(256))).toBe(true);
    expect(csrfValido("a_b-c.d/e+f=g~hijk")).toBe(true);
  });

  it("indica o campo que mudou quando o formulario falha", () => {
    const semCsrf = '<input name="csrf_token" value="curto"><input name="script_case_init" value="1">';
    expect(() => analisarFormulario(semCsrf)).toThrow(
      expect.objectContaining({ motivo: "layout_mudou", etapa: "login_formulario", campo: "csrf_token" }) as Error,
    );
    const semInicio = `<input name="csrf_token" value="${"a".repeat(20)}"><input name="script_case_init" value="12a">`;
    expect(() => analisarFormulario(semInicio)).toThrow(expect.objectContaining({ campo: "script_case_init" }) as Error);
  });

  it("aceita script_case_init so com 1 a 10 digitos", () => {
    for (const ruim of ["", "12a", "12345678901", "1 2", "-1"]) {
      expect(inicioScriptValido(ruim)).toBe(false);
    }
    expect(inicioScriptValido("1234567890")).toBe(true);
  });

  it("descarta campos ocultos opcionais com caracteres fora da lista", () => {
    const html = FORMULARIO.replace('value="7"', 'value="7&x=1é"');
    expect(analisarFormulario(html).opcionais.nmgp_num_form).toBe("");
    const controle = FORMULARIO.replace('value="7"', 'value="7\u0001"');
    expect(analisarFormulario(controle).opcionais.nmgp_num_form).toBe("");
  });

  it("valida data-viagem e monta o caminho da viagem", () => {
    expect(viagemValida("8286")).toBe(true);
    for (const ruim of ["1&vFiltroF=2", "../Login/", "//evil.example", "", "12345678901"]) {
      expect(viagemValida(ruim)).toBe(false);
      expect(() => caminhoDaViagem(ruim, "viagem")).toThrow(FalhaSce);
    }
    expect(caminhoDaViagem("8286", "viagem")).toBe("/PainelViagemSession/PainelViagemSession.php?vViagem=8286");
  });
});

describe("resposta do login", () => {
  it("aceita so quando redirInfo vem preenchido", () => {
    expect(loginAceito('{"redirInfo":{"action":"x"}}')).toBe(true);
    expect(loginAceito('{"redirInfo":"menu.php"}')).toBe(true);
    expect(loginAceito('lixo {"redirInfo":"menu.php"} lixo')).toBe(false);
    expect(loginAceito('{"redirInfo":""}')).toBe(false);
    expect(loginAceito('{"redirInfo":{}}')).toBe(false);
    expect(loginAceito('{"redirInfo":null}')).toBe(false);
    expect(loginAceito("{}")).toBe(false);
    expect(loginAceito("<html>erro</html>")).toBe(false);
    expect(loginAceito("{quebrado")).toBe(false);
    expect(loginAceito("[1]")).toBe(false);
  });
});

describe("cookie de sessao", () => {
  it("guarda so o PHPSESSID com valor valido e ignora atributos", () => {
    expect(sessaoDosCabecalhos(["PHPSESSID=abc123,def-4; path=/; HttpOnly", "outro=1"])).toBe("abc123,def-4");
    expect(sessaoDosCabecalhos(["outro=1"])).toBeNull();
    expect(sessaoDosCabecalhos([])).toBeNull();
  });

  it("recusa valor com caracteres estranhos ou grande demais", () => {
    expect(sessaoDosCabecalhos(["PHPSESSID=a b"])).toBe(false);
    expect(sessaoDosCabecalhos(["PHPSESSID=a\r\nSet-Cookie: x=1"])).toBe(false);
    expect(sessaoDosCabecalhos(["PHPSESSID=" + "a".repeat(4096)])).toBe(false);
    expect(sessaoDosCabecalhos(["PHPSESSID=a;b"])).toBe("a");
    expect(sessaoDosCabecalhos(["PHPSESSID="])).toBe(false);
  });
});

describe("origem fixa", () => {
  it("so aceita https, host exato, sem porta nem credencial", () => {
    expect(origemConfere("https://sce-es.containersol.com.br/Login/")).toBe(true);
    for (const ruim of [
      "http://sce-es.containersol.com.br/",
      "https://sce-es.containersol.com.br:8443/",
      "https://user:senha@sce-es.containersol.com.br/",
      "https://sce-es.containersol.com.br.evil.example/",
      "https://evil.example/",
      "//sce-es.containersol.com.br/",
      "nao e url",
    ]) {
      expect(origemConfere(ruim)).toBe(false);
    }
  });
});

describe("cliente do SCE", () => {
  it("segue ate tres saltos dentro do SCE e conta cada salto como requisicao", async () => {
    const { deps, chamadas } = ambiente((_, indice) =>
      indice < 2 ? redireciona("/Login/") : ok("pagina", [["Set-Cookie", "PHPSESSID=s1; path=/"]]),
    );
    const cliente = new ClienteSce(deps, null);
    const pagina = await cliente.obter("/PainelViagem/PainelViagem.php?vFiltroF=1", "painel");
    expect(pagina.caminho).toBe("/Login/");
    expect(chamadas).toHaveLength(3);
    expect(cliente.totalDeRequisicoes()).toBe(3);
    expect(cliente.cookie).toBe("s1");
  });

  it("recusa redirecionamento para outro host, http, porta, credencial e quarto salto", async () => {
    for (const destino of [
      "https://evil.example/x",
      "http://sce-es.containersol.com.br/x",
      "https://sce-es.containersol.com.br:444/x",
      "https://u:p@sce-es.containersol.com.br/x",
      "//evil.example/x",
      "https://sce-es.containersol.com.br/" + "a".repeat(3000),
    ]) {
      const { deps, chamadas } = ambiente(() => redireciona(destino));
      const cliente = new ClienteSce(deps, "abc");
      await expect(cliente.obter("/x", "painel")).rejects.toMatchObject({ motivo: "redirecionamento_recusado" });
      expect(chamadas).toHaveLength(1);
    }
    const { deps } = ambiente(() => redireciona("/outra"));
    await expect(new ClienteSce(deps, null).obter("/x", "painel")).rejects.toMatchObject({
      motivo: "redirecionamento_recusado",
    });
  });

  it("envia o cookie so ao SCE e nunca um valor invalido", async () => {
    const { deps, chamadas } = ambiente(() => ok("x"));
    await new ClienteSce(deps, "valido-1").obter("/x", "painel");
    await new ClienteSce(deps, "inv alido").obter("/y", "painel");
    expect(chamadas[0]?.cookie).toBe("PHPSESSID=valido-1");
    expect(chamadas[1]?.cookie).toBeNull();
    expect(chamadas.every((chamada) => chamada.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(true);
  });

  it("espera meio segundo entre requisicoes e para na dezessete", async () => {
    const { deps, chamadas, esperas } = ambiente(() => ok("x"));
    const cliente = new ClienteSce(deps, null);
    for (let indice = 0; indice < MAXIMO_REQUISICOES; indice += 1) {
      await cliente.obter("/x", "painel");
    }
    expect(esperas).toEqual(Array.from({ length: MAXIMO_REQUISICOES - 1 }, () => 500));
    await expect(cliente.obter("/x", "painel")).rejects.toMatchObject({ motivo: "limite_requisicoes" });
    expect(chamadas).toHaveLength(MAXIMO_REQUISICOES);
    expect(cliente.restante()).toBe(0);
  });

  it("recusa pagina de mais de 2 MB, pelo cabecalho e pelo fluxo, e pagina vazia", async () => {
    const grande = new Uint8Array(2 * 1024 * 1024 + 1);
    const { deps } = ambiente(() => ok(grande));
    await expect(new ClienteSce(deps, null).obter("/x", "painel")).rejects.toMatchObject({ motivo: "grande_demais" });
    const declarado = ambiente(() => {
      const resposta = ok("curto");
      resposta.headers.set("Content-Length", "99999999");
      return resposta;
    });
    await expect(new ClienteSce(declarado.deps, null).obter("/x", "painel")).rejects.toMatchObject({
      motivo: "grande_demais",
    });
    const vazio = ambiente(() => ok(""));
    await expect(new ClienteSce(vazio.deps, null).obter("/x", "painel")).rejects.toMatchObject({ motivo: "vazio" });
  });

  it("traduz status HTTP, erro de rede e tempo esgotado", async () => {
    const erro500 = ambiente(() => new Response("sentinela", { status: 500 }));
    await expect(new ClienteSce(erro500.deps, null).obter("/x", "painel")).rejects.toMatchObject({
      motivo: "http_status",
      status: 500,
    });
    const rede = ambiente(() => Promise.reject(new Error("sentinela-de-erro")));
    const falha = await new ClienteSce(rede.deps, null).obter("/x", "painel").catch((erro: unknown) => erro);
    expect(falha).toMatchObject({ motivo: "rede" });
    expect(JSON.stringify(falha)).not.toContain("sentinela");
    const lento = ambiente(() => new Promise<Response>(() => undefined));
    await expect(new ClienteSce({ ...lento.deps, timeoutMs: 20 }, null).obter("/x", "painel")).rejects.toMatchObject({
      motivo: "tempo_esgotado",
    });
  });

  it("recusa Set-Cookie invalido como login_recusado", async () => {
    const { deps } = ambiente(() => ok("x", [["Set-Cookie", "PHPSESSID=" + "a".repeat(4096)]]));
    await expect(new ClienteSce(deps, null).obter("/x", "painel")).rejects.toMatchObject({ motivo: "login_recusado" });
  });
});

describe("entrar no SCE", () => {
  const credenciais = { usuario: "usuario-teste", senha: "a&b=c+d%e f" };

  function servidor(respostaDoPost: () => Response) {
    return ambiente((chamada) => {
      if (chamada.metodo === "GET") {
        return ok(FORMULARIO, [["Set-Cookie", "PHPSESSID=sess1; path=/"]]);
      }
      return respostaDoPost();
    });
  }

  it("busca o formulario, envia o POST codificado e guarda o cookie", async () => {
    const { deps, chamadas } = servidor(() => ok('{"redirInfo":{"a":1}}'));
    const cliente = new ClienteSce(deps, null);
    await entrar(cliente, credenciais, 99, undefined);
    expect(chamadas.map((chamada) => chamada.metodo)).toEqual(["GET", "POST"]);
    expect(chamadas[1]?.corpo).toContain("rsargs[]=a%26b%3Dc%2Bd%25e%20f");
    expect(chamadas[1]?.cookie).toBe("PHPSESSID=sess1");
    expect(cliente.cookie).toBe("sess1");
  });

  it("trata 302 e 307 do POST como recusa e nao reenvia o corpo", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      const { deps, chamadas } = servidor(() => redireciona("https://evil.example/", status));
      await expect(entrar(new ClienteSce(deps, null), credenciais, 99)).rejects.toMatchObject({
        motivo: "login_recusado",
      });
      expect(chamadas.filter((chamada) => chamada.metodo === "POST")).toHaveLength(1);
      expect(chamadas.every((chamada) => chamada.url.startsWith("https://sce-es.containersol.com.br/"))).toBe(true);
    }
  });

  it("recusa resposta sem redirInfo", async () => {
    const { deps } = servidor(() => ok('{"redirInfo":""}'));
    await expect(entrar(new ClienteSce(deps, null), credenciais, 99)).rejects.toMatchObject({
      motivo: "login_recusado",
    });
  });

  it("preenche o diagnostico so com numeros e booleanos, sem texto do SCE", async () => {
    const { deps } = servidor(() => ok('{"redirInfo":{"a":"SENTINELA"},"x":"SENTINELA"}'));
    const diagnostico = diagnosticoVazio();
    await entrar(new ClienteSce(deps, null), credenciais, 99, undefined, diagnostico);
    expect(diagnostico).toEqual({
      getStatus: 200,
      postStatus: 200,
      cookie: true,
      redirInfo: true,
      json: true,
      tamanho: '{"redirInfo":{"a":"SENTINELA"},"x":"SENTINELA"}'.length,
      resultado: null,
      erros: 0,
      chaves: ["redirInfo", "x"],
      mensagem: null,
    });
    expect(JSON.stringify(diagnostico)).not.toContain("SENTINELA");
  });

  it("login sem redirInfo, com json ou sem json, recusa e marca o diagnostico", async () => {
    for (const [corpo, json, motivo] of [
      ['{"outro":1}', true, "login_recusado"],
      ["<html>pagina</html>", false, "layout_mudou"],
    ] as const) {
      const { deps } = servidor(() => ok(corpo));
      const diagnostico = diagnosticoVazio();
      await expect(entrar(new ClienteSce(deps, null), credenciais, 99, undefined, diagnostico)).rejects.toMatchObject({
        motivo,
      });
      expect(diagnostico).toMatchObject({ postStatus: 200, redirInfo: false, json });
    }
  });

  it("guarda o status do POST quando o SCE responde com erro", async () => {
    const { deps } = servidor(() => new Response("x", { status: 500 }));
    const diagnostico = diagnosticoVazio();
    await expect(entrar(new ClienteSce(deps, null), credenciais, 99, undefined, diagnostico)).rejects.toMatchObject({
      motivo: "http_status",
    });
    expect(diagnostico).toMatchObject({ getStatus: 200, postStatus: 500, tamanho: null });
  });

  it("reaproveita a pagina de login que ja veio no redirecionamento", async () => {
    const { deps, chamadas } = servidor(() => ok('{"redirInfo":"x"}'));
    const cliente = new ClienteSce(deps, "antigo");
    await entrar(cliente, credenciais, 99, { bytes: new TextEncoder().encode(FORMULARIO), caminho: "/Login/" });
    expect(chamadas.map((chamada) => chamada.metodo)).toEqual(["POST"]);
  });

  it("falha com layout_mudou quando a pagina nao e a de login", async () => {
    const { deps } = ambiente(() => ok(FORMULARIO));
    const cliente = new ClienteSce(deps, null);
    await expect(
      entrar(cliente, credenciais, 99, { bytes: new TextEncoder().encode(FORMULARIO), caminho: "/outra/" }),
    ).rejects.toMatchObject({ motivo: "layout_mudou" });
  });
});
