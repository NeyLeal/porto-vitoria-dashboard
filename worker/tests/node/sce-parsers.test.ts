import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodificarLatin1 } from "../../src/coleta/html.ts";
import { bercoETerminal, navioDe } from "../../src/coleta/normalizacao.ts";
import { analisarPainel } from "../../src/coleta/parserPainel.ts";
import { analisarPlanejamento, cargaPredominante } from "../../src/coleta/parserPlanejamento.ts";
import { analisarTernos } from "../../src/coleta/parserTernos.ts";
import { paginaSemSessao } from "../../src/coleta/sessao.ts";
import { dataBrParaIso, diaParaData } from "../../src/coleta/tempo.ts";
import { inteiroComPonto, inteiroComSinal, inteiroComVirgula, textoLimpo, textoSeguro } from "../../src/coleta/texto.ts";
import { FalhaSce } from "../../src/coleta/tipos.ts";

const PASTA = new URL("../amostras/sce/", import.meta.url);
const AGORA = new Date("2026-12-10T21:00:00-03:00");

function amostra(nome: string): string {
  return decodificarLatin1(readFileSync(new URL(nome, PASTA)));
}

function abertos(html = amostra("painel-abertos.html")) {
  return analisarPainel(html, "menuEmAnd", "painel");
}

function cartaoMinimo(viagem: string, extra = ""): string {
  return `<div class="bloco_navio" data-viagem="${viagem}"><h2>NAVIO TESTE<br></h2><span style="x"> Vol</span><div class="bloco"><p><span class="label">Operador:</span> OP </p><p><span class="label">Berço: </span> VIX101 - Vitoria </p></div><div class="bloco"><p><span class="label">Início: </span> 01/12/2026 </p><p><span class="label">Ult. Req.: </span> </p></div><table><thead><tr><th>BLOCO</th></tr></thead><tbody><tr><td>Previsto:</td><td>10</td><td>1.000</td></tr><tr><td>Realizado:</td><td>0</td><td>0</td></tr><tr><td>Saldo:</td><td>10</td><td>1.000</td></tr></tbody></table>${extra}</div>`;
}

function pagina(...cartoes: string[]): string {
  return `<a class="menuEmAnd">Em Aberto</a>${cartoes.join("\n")}`;
}

describe("painel do SCE", () => {
  it("le os quatorze cartoes de Em Aberto com tipo, berco, terminal, inicio e quantidades", () => {
    const cartoes = abertos();
    expect(cartoes).toHaveLength(14);
    const spanaco = cartoes.find((cartao) => cartao.viagem === "8287");
    expect(spanaco).toMatchObject({
      navio: "SPANACO STAR",
      tipo: "volume",
      operador: "GERDAU",
      berco: "PRMPS2",
      terminal: "Praia Mole",
      inicio: "2026-12-10",
      etiqueta: "BLOCO",
      previsto: { unidades: 195, kg: 5544380 },
      realizado: { unidades: 15, kg: 528860 },
      saldo: { unidades: 180, kg: 5015520 },
    });
  });

  it("separa as duas operacoes de GREEN KOTKA e normaliza o navio", () => {
    const cartoes = abertos().filter((cartao) => cartao.navio === "GREEN KOTKA");
    expect(cartoes.map((cartao) => [cartao.viagem, cartao.tipo, cartao.terminal])).toEqual([
      ["8297", "volume", "PORTMAC"],
      ["8295", "conteiner", "TVV"],
    ]);
    expect(cartoes[0]?.nomeSce).toBe("GREEN KOTKA VOY 18");
  });

  it("le o tipo veiculo, a ultima requisicao e a etiqueta do cabecalho", () => {
    const carro = abertos().find((cartao) => cartao.viagem === "8298");
    expect(carro).toMatchObject({ tipo: "veiculo", ultimaRequisicao: "10/12/2026 - 01h", etiqueta: "Veic" });
  });

  it("le Encerrado mesmo com o rotulo Termino", () => {
    const cartoes = analisarPainel(amostra("painel-encerrados.html"), "menuEncerrado", "painel_encerrado");
    expect(cartoes).toHaveLength(16);
    expect(cartoes[0]).toMatchObject({
      viagem: "8283",
      navio: "GRANDE SIERRA LEONE",
      inicio: "2026-12-08",
      ultimaRequisicao: "08/12/2026 - 19h",
      realizado: { unidades: 371, kg: 1734129 },
    });
  });

  it("ignora o bloco comentado sem data-viagem", () => {
    expect(abertos().every((cartao) => /^[0-9]+$/.test(cartao.viagem))).toBe(true);
  });

  it("descarta cartao com data-viagem fora da lista branca", () => {
    for (const ruim of ["1&vFiltroF=2", "../Login/", "//evil.example", "", "12345678901", "1 2", "-1"]) {
      expect(abertos(pagina(cartaoMinimo(ruim), cartaoMinimo("77")))).toHaveLength(1);
    }
  });

  it("falha com layout_mudou quando so ha cartoes invalidos", () => {
    expect(() => abertos(pagina(cartaoMinimo("1&x=2")))).toThrow(FalhaSce);
  });

  it("falha com layout_mudou sem o menu da pagina", () => {
    expect(() => analisarPainel("<html>login</html>", "menuEmAnd", "painel")).toThrow(FalhaSce);
  });

  it("aceita pagina sem operacoes", () => {
    expect(abertos(pagina())).toEqual([]);
  });

  it("falha com mais de 200 operacoes", () => {
    const muitas = Array.from({ length: 201 }, (_, indice) => cartaoMinimo(String(indice + 1)));
    expect(() => abertos(pagina(...muitas))).toThrow(FalhaSce);
    expect(abertos(pagina(...muitas.slice(0, 200)))).toHaveLength(200);
  });

  it("falha quando falta a linha Previsto", () => {
    const quebrado = cartaoMinimo("55").replace("Previsto:", "Planejado:");
    expect(() => abertos(pagina(quebrado))).toThrow(FalhaSce);
  });

  it("descarta tipo desconhecido sem derrubar os demais", () => {
    const outro = cartaoMinimo("56").replace(" Vol<", " Xyz<");
    expect(abertos(pagina(outro, cartaoMinimo("57"))).map((cartao) => cartao.viagem)).toEqual(["57"]);
  });

  it("limpa tags, entidades e caracteres de controle do texto vindo do SCE", () => {
    const sujo = cartaoMinimo("58")
      .replace("NAVIO TESTE", "NAVIO <script>x</script> &lt;img onerror=1&gt;‮\u0007")
      .replace(" OP ", " OP&amp;CO ");
    const [cartao] = abertos(pagina(sujo));
    const nome = cartao?.nomeSce ?? "";
    expect(nome.includes("<") || nome.includes(">") || nome.includes("\u202e") || nome.includes("\u0007")).toBe(false);
    expect(cartao?.nomeSce).toContain("img onerror=1");
    expect(cartao?.operador).toBe("OP&CO");
  });

  it("limita o texto a 120 caracteres", () => {
    const longo = cartaoMinimo("59").replace("NAVIO TESTE", "N".repeat(500));
    expect(abertos(pagina(longo))[0]?.nomeSce).toHaveLength(120);
  });

  it("transforma numeros invalidos em null", () => {
    const ruim = cartaoMinimo("60").replace("<td>10</td><td>1.000</td>", "<td>1e400</td><td>-5</td>");
    expect(abertos(pagina(ruim))[0]?.previsto).toEqual({ unidades: null, kg: null });
  });
});

function paraAspasDuplas(html: string): string {
  return html.replaceAll("'", '"');
}

function comEspacosNosAtributos(html: string): string {
  return html.replaceAll(/ (class|id|data-viagem)='/g, " $1 =\t'").replaceAll(/ (class|id|data-viagem)="/g, " $1\t= \"");
}

describe("painel real em producao", () => {
  it("le os quatorze cartoes do painel aberto com todos os campos preenchidos", () => {
    const cartoes = abertos();
    expect(cartoes).toHaveLength(14);
    for (const cartao of cartoes) {
      expect(cartao.navio).not.toBe("");
      expect(cartao.operador).not.toBeNull();
      expect(cartao.berco).not.toBeNull();
      expect(cartao.inicio).not.toBeNull();
      for (const quantidade of [cartao.previsto, cartao.realizado, cartao.saldo]) {
        expect(quantidade.unidades).not.toBeNull();
        expect(quantidade.kg).not.toBeNull();
      }
    }
  });

  it("o mesmo painel com aspas duplas da o mesmo resultado, aberto e encerrado", () => {
    const aberto = amostra("painel-abertos.html");
    expect(abertos(paraAspasDuplas(aberto))).toEqual(abertos(aberto));
    const encerrado = amostra("painel-encerrados.html");
    const ler = (html: string) => analisarPainel(html, "menuEncerrado", "painel_encerrado");
    expect(ler(paraAspasDuplas(encerrado))).toEqual(ler(encerrado));
    expect(ler(encerrado).length).toBeGreaterThan(0);
  });

  it("aceita espacos e tabs em volta do igual dos atributos", () => {
    const aberto = amostra("painel-abertos.html");
    expect(abertos(comEspacosNosAtributos(aberto))).toEqual(abertos(aberto));
    expect(abertos(comEspacosNosAtributos(paraAspasDuplas(aberto)))).toEqual(abertos(aberto));
  });

  it("planejamento e ternos aceitam aspas simples, duplas e espacos", () => {
    const volume = amostra("planejamento-volume.html");
    const esperado = analisarPlanejamento(volume);
    expect(esperado).toHaveLength(3);
    const simples = volume.replaceAll('id="id_sc_field_', "id = 'id_sc_field_").replaceAll(/(id = 'id_sc_field_[a-z]+_\d+)"/g, "$1'");
    expect(analisarPlanejamento(simples)).toEqual(esperado);
    expect(analisarPlanejamento(comEspacosNosAtributos(volume))).toEqual(esperado);
    const ternos = amostra("ternos-volume.html");
    const linhas = analisarTernos(ternos, AGORA);
    expect(analisarTernos(ternos.replaceAll('"', "'"), AGORA)).toEqual(linhas);
    expect(analisarTernos(comEspacosNosAtributos(ternos), AGORA)).toEqual(linhas);
  });

  it("planejamento de contêiner com Registros nao encontrados devolve lista vazia", () => {
    expect(analisarPlanejamento(amostra("planejamento-conteiner.html"))).toEqual([]);
  });

  it("paginas de 2 MB com aspas desbalanceadas e tabs terminam rapido", () => {
    const lixo = (trecho: string): string => trecho.repeat(Math.ceil((2 * 1024 * 1024) / trecho.length));
    const paginas = [
      `<a class='menuEmAnd'>${lixo(" class=' data-viagem=\" id\t=\t'")}`,
      lixo(" id=' class=\" cdiatit\t'"),
      lixo(" id\t=\t\"id_sc_field_porao_1 class='ctertit"),
      `<div id="div_session_write"></div><div class="cdiatit"> 10</div><div class="cpertit"> 13h</div>${lixo('<div class="ctertit"> #-</div>')}<div class="ctercorpo">x</div>`,
      `<div class="cdiatit"> 99</div><div class="cpertit"> 13h</div>${lixo('<div class="ctertit"> #A</div>')}<div class="ctercorpo">x</div>`,
      `<a class='menuEmAnd'>${lixo("<div data-viagem='1'>")}`,
    ];
    for (const pagina of paginas) {
      const antes = performance.now();
      try {
        analisarPainel(pagina, "menuEmAnd", "painel");
      } catch {
        void 0;
      }
      try {
        analisarPlanejamento(pagina);
      } catch {
        void 0;
      }
      try {
        analisarTernos(pagina, AGORA);
      } catch {
        void 0;
      }
      expect(performance.now() - antes).toBeLessThan(250);
    }
  });
});

describe("deteccao de sessao invalida", () => {
  it("sem menu e com Usuario nao autorizado, Fseg ou F1 e sessao invalida", () => {
    expect(paginaSemSessao("<html>Usuário não autorizado</html>", "menuEmAnd")).toBe(true);
    expect(paginaSemSessao("<html>Usu&aacute;rio n&atilde;o autorizado</html>", "menuEmAnd")).toBe(true);
    expect(paginaSemSessao("<form name='Fseg' action='x'></form>", "menuEmAnd")).toBe(true);
    expect(paginaSemSessao('<form id="F1" name = "F1"></form>', "menuEmAnd")).toBe(true);
    expect(paginaSemSessao("<form name='F1'></form>", null)).toBe(true);
  });

  it("com o menu presente nunca e sessao invalida, mesmo com o texto num cartao", () => {
    expect(paginaSemSessao("<a class='menuEmAnd'></a><h2>Usuário não autorizado</h2><form name='Fseg'>", "menuEmAnd")).toBe(false);
  });

  it("pagina sem menu e sem marcador de login nao e sessao invalida", () => {
    expect(paginaSemSessao("<html>outra coisa</html>", "menuEmAnd")).toBe(false);
    expect(paginaSemSessao(amostra("ternos-volume.html"), null)).toBe(false);
    expect(paginaSemSessao(amostra("planejamento-volume.html"), null)).toBe(false);
  });
});

describe("planejamento do SCE", () => {
  it("le saldo negativo de porao conferido acima do planejado", () => {
    const html = amostra("planejamento-volume.html").replace(
      '<span id="id_sc_field_pesosaldo_1">15.423</span>',
      '<span id="id_sc_field_pesosaldo_1">-1.234</span>',
    );
    expect(analisarPlanejamento(html)[0]?.saldoKg).toBe(-1234);
    expect(inteiroComSinal("-15")).toBe(-15);
    expect(inteiroComSinal("-0")).toBe(0);
    expect(inteiroComSinal("15.423")).toBe(15423);
    expect(inteiroComSinal("-")).toBeNull();
  });

  it("le os poroes de uma operacao de volume", () => {
    const poroes = analisarPlanejamento(amostra("planejamento-volume.html"));
    expect(poroes.map((porao) => porao.porao)).toEqual(["2", "3", "4"]);
    expect(poroes[0]).toEqual({
      porao: "2",
      portoDestino: "GUAYAQUIL",
      carga: "FIO MAQUINA",
      planejadoKg: 3737185,
      conferidoKg: 3721762,
      saldoKg: 15423,
    });
    expect(cargaPredominante(poroes)).toBe("FIO MAQUINA");
  });

  it("devolve lista vazia para Registros nao encontrados", () => {
    expect(analisarPlanejamento(amostra("planejamento-conteiner.html"))).toEqual([]);
  });

  it("falha quando a pagina nao tem poroes nem a mensagem de vazio", () => {
    expect(() => analisarPlanejamento("<html></html>")).toThrow(FalhaSce);
  });

  it("falha com mais de 30 poroes", () => {
    const linhas = Array.from({ length: 31 }, (_, indice) => `<span id="id_sc_field_porao_${String(indice + 1)}">${String(indice + 1)}</span>`);
    expect(() => analisarPlanejamento(linhas.join(""))).toThrow(FalhaSce);
    expect(analisarPlanejamento(linhas.slice(0, 30).join(""))).toHaveLength(30);
  });

  it("devolve null quando nao ha carga predominante", () => {
    expect(cargaPredominante([])).toBeNull();
  });
});

describe("ternos do SCE", () => {
  it("le dia, turno, equipe, unidades e kg com virgula de milhar", () => {
    const linhas = analisarTernos(amostra("ternos-volume.html"), AGORA);
    expect(linhas).toHaveLength(21);
    expect(linhas[1]).toEqual({ data: "2026-12-10", periodo: "19h", porao: "2", unidades: 104, kg: 228726 });
    expect(linhas[0]).toEqual({ data: "2026-12-10", periodo: "01h", porao: "2", unidades: null, kg: null });
  });

  it("le equipes de conteiner e veiculo e trata barra sozinha como null", () => {
    expect(analisarTernos(amostra("ternos-conteiner.html"), AGORA)).toHaveLength(33);
    expect(analisarTernos(amostra("ternos-veiculos.html"), AGORA)).toEqual([
      { data: "2026-12-10", periodo: "13h", porao: "CR", unidades: 50, kg: 85544 },
      { data: "2026-12-10", periodo: "13h", porao: "MQ", unidades: null, kg: null },
      { data: "2026-12-10", periodo: "13h", porao: "CG", unidades: null, kg: null },
    ]);
  });

  it("volta um mes quando o dia e maior que o de hoje, inclusive na virada do ano", () => {
    expect(diaParaData(28, new Date("2026-12-02T12:00:00-03:00"))).toBe("2026-11-28");
    expect(diaParaData(31, new Date("2027-01-02T12:00:00-03:00"))).toBe("2026-12-31");
    expect(diaParaData(2, new Date("2026-12-02T12:00:00-03:00"))).toBe("2026-12-02");
    expect(diaParaData(31, new Date("2026-12-02T12:00:00-03:00"))).toBeNull();
    expect(diaParaData(0, AGORA)).toBeNull();
  });

  it("nunca devolve nome, matricula, C/M ou Fiscal", () => {
    const html = amostra("ternos-volume.html").replaceAll("NOME", "SENTINELA-NOME").replaceAll("0000", "SENTINELA-MATRICULA");
    const saida = JSON.stringify(analisarTernos(html, AGORA));
    expect(saida).not.toContain("SENTINELA");
    expect(saida).not.toMatch(/C\/M|Fiscal/);
  });

  it("interpreta Sem Producao como null", () => {
    const html = amostra("ternos-veiculos.html").replace("/ <br>", "Sem Produção<br>");
    const linhas = analisarTernos(html, AGORA);
    expect(linhas.every((linha, indice) => indice === 0 || linha.unidades === null)).toBe(true);
  });

  it("rejeita equipe fora da lista branca", () => {
    const html = amostra("ternos-veiculos.html").replace("#CR", "#<b>x</b>&amp;ruim-demais");
    expect(analisarTernos(html, AGORA).map((linha) => linha.porao)).toEqual(["MQ", "CG"]);
  });

  it("falha com mais de 500 linhas de producao", () => {
    const equipe = '<div class="cter"><div class="ctertit"> #1</div><div class="ctercorpo"><span class="ctercorpon"> N</span><br> 1 / 1,000<br> C/M= x</div></div>';
    const montar = (quantidade: number): string =>
      `<div id="div_session_write"></div><div class="cdiatit"> 10</div><div class="cpertit"> 13h</div>${equipe.repeat(quantidade)}`;
    expect(analisarTernos(montar(500), AGORA)).toHaveLength(500);
    expect(() => analisarTernos(montar(501), AGORA)).toThrow(FalhaSce);
  });

  it("descarta numeros invalidos", () => {
    const html = amostra("ternos-veiculos.html").replace("50 / 85,544", "1e400 / 85,544");
    expect(analisarTernos(html, AGORA)[0]).toMatchObject({ unidades: null, kg: null });
  });
});

describe("amostras sem dados de pessoas", () => {
  const ARQUIVOS = readdirSync(PASTA).filter((nome) => nome.endsWith(".html"));

  it("mantem so marcadores no nome, em C/M e em Fiscal", () => {
    expect(ARQUIVOS).toHaveLength(7);
    for (const nome of ARQUIVOS) {
      const html = amostra(nome);
      for (const achado of html.matchAll(/class="ctercorpon">([^<]*)</g)) {
        expect((achado[1] ?? "").trim()).toMatch(/^(0000 )?NOME$/);
      }
      for (const achado of html.matchAll(/(?:C\/M|Fiscal)=([^<]*)</g)) {
        expect((achado[1] ?? "").trim()).toMatch(/^(0000 )?NOME$/);
      }
    }
  });

  it("nao tem cookie, token preenchido, e-mail nem CPF", () => {
    for (const nome of ARQUIVOS) {
      const html = amostra(nome);
      expect(html).not.toMatch(/PHPSESSID=/i);
      expect(html).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
      expect(html).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      for (const achado of html.matchAll(/csrf_token[^>]*>/gi)) {
        expect(achado[0]).not.toMatch(/value\s*=\s*["'][^"']+["']/i);
      }
    }
  });

  it("guarda as amostras em ISO-8859-1", () => {
    const bytes = readFileSync(new URL("painel-abertos.html", PASTA));
    expect(bytes.includes(0xe7)).toBe(true);
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).toThrow();
  });
});

describe("texto e numeros", () => {
  it("decodifica entidades uma vez so", () => {
    expect(textoLimpo("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
    expect(textoLimpo("a&nbsp;&nbsp;b")).toBe("a b");
    expect(textoLimpo("&#x41;&#66;&Ccedil;&unknown;&#0;")).toBe("ABÇ&unknown;&#0;");
  });

  it("remove controles, formatacao e colapsa espacos", () => {
    expect(textoLimpo("  a​‮b \n\t c  ")).toBe("ab c");
  });

  it("trata vazio, hifen e ponto como ausente e limita o tamanho", () => {
    expect(textoSeguro("&nbsp;")).toBeNull();
    expect(textoSeguro("-")).toBeNull();
    expect(textoSeguro("x".repeat(300))).toHaveLength(120);
  });

  it("le inteiros com ponto e com virgula de milhar de forma estrita", () => {
    expect(inteiroComPonto("5.544.380")).toBe(5544380);
    expect(inteiroComPonto("0")).toBe(0);
    expect(inteiroComPonto("5,544")).toBeNull();
    expect(inteiroComPonto("1e400")).toBeNull();
    expect(inteiroComPonto("-3")).toBeNull();
    expect(inteiroComPonto("12.34")).toBeNull();
    expect(inteiroComVirgula("112,818")).toBe(112818);
    expect(inteiroComVirgula("112.818")).toBeNull();
    expect(inteiroComVirgula("9999999999999999999")).toBeNull();
  });

  it("valida datas", () => {
    expect(dataBrParaIso("10/12/2026")).toBe("2026-12-10");
    expect(dataBrParaIso("31/02/2026")).toBeNull();
    expect(dataBrParaIso("2026-12-10")).toBeNull();
  });
});

describe("normalizacao de navio, berco e terminal", () => {
  it("corta VOY, parenteses e normaliza maiusculas e espacos", () => {
    expect(navioDe("green  kotka<br>VOY 18 (TVV 1)", "x")).toBe("GREEN KOTKA");
    expect(navioDe("ANGELE N (PLACA - EUROPA)", "x")).toBe("ANGELE N");
    expect(navioDe("MORNING CAROL VOY VD631", "x")).toBe("MORNING CAROL");
    expect(navioDe("<br>VOY 1", "NOME SCE")).toBe("NOME SCE");
  });

  it("separa berco e terminal e converte os nomes conhecidos", () => {
    expect(bercoETerminal("VIX206 - PORTMAC")).toEqual({ berco: "206", terminal: "PORTMAC" });
    expect(bercoETerminal("PRMPS3 - P. Mole")).toEqual({ berco: "PRMPS3", terminal: "Praia Mole" });
    expect(bercoETerminal("VIX102 - Vitoria")).toEqual({ berco: "102", terminal: "Vitória" });
    expect(bercoETerminal("VIX102")).toEqual({ berco: "102", terminal: null });
    expect(bercoETerminal(null)).toEqual({ berco: null, terminal: null });
  });
});
