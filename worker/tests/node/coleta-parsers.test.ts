import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { carregarJson, interpretarAgenda, interpretarBercosAgora } from "../../src/coleta/parserJson.ts";
import { interpretarLineup, progressoDoNavio } from "../../src/coleta/parserLineup.ts";
import { interpretarPcn } from "../../src/coleta/parserPcn.ts";
import { LayoutMudou } from "../../src/coleta/tipos.ts";
import type { NavioLineup } from "../../src/coleta/tipos.ts";

const AMOSTRAS = join(import.meta.dirname, "..", "amostras");

function ler(nome: string, codificacao: string): string {
  return new TextDecoder(codificacao).decode(readFileSync(join(AMOSTRAS, nome)));
}

function pcn(nome: string) {
  return interpretarPcn(ler(nome, "utf-8"));
}

function lineup() {
  return interpretarLineup(ler("lineup.html", "iso-8859-1"));
}

describe("parser PCN", () => {
  it("le os atracados com todos os campos", () => {
    const pagina = pcn("atracado.html");
    expect(pagina.atualizadaEm).toBe("2026-12-09T10:11:01-03:00");
    expect(pagina.navios).toHaveLength(6);
    const topazio = pagina.navios[1];
    expect(topazio).toMatchObject({
      duv: "528472026",
      identificador: "2164-0/2026",
      berco: "103",
      navio: "SAPURA TOPAZIO (REB)",
      bandeira: "Brasil",
      comprimentoM: 146,
      caladoChegada: "5/5",
      caladoSaida: "5/5",
      cais: "Vitoria",
      terminal: "Vitória",
      data1: "2026-12-08T19:35:00-03:00",
      data2: "2026-12-11T17:00:00-03:00",
    });
    expect(topazio?.cargas).toEqual([
      { operacao: "desembarque", mercadoria: "Carga Geral Offshore", quantidade: 2000, unidade: "t", embalagem: "Outras" },
    ]);
  });

  it("preserva acentos e aceita navio sem DUV", () => {
    const pagina = pcn("atracado.html");
    expect(pagina.navios[0]?.navio).toBe("MACAÉ");
    expect(pagina.navios[0]?.duv).toBeNull();
    expect(pagina.navios[0]?.operador).toBeNull();
    expect(pagina.navios[2]?.operador).toBe("MULTILIFT LOGÍSTICA LTDA");
    expect(pagina.navios[2]?.cargas[0]?.mercadoria).toBe("Bobinas de aços inoxidáveis");
    expect(pagina.navios[2]?.cargas[0]?.operacao).toBe("embarque");
  });

  it("converte valores ausentes em nulo", () => {
    const pagina = pcn("atracado.html");
    expect(pagina.navios[0]?.cargas[0]).toEqual({
      operacao: "desembarque",
      mercadoria: null,
      quantidade: null,
      unidade: null,
      embalagem: null,
    });
    expect(pagina.navios[4]?.cargas[0]?.mercadoria).toBeNull();
    expect(pagina.navios[4]?.cargas[0]?.quantidade).toBeNull();
    expect(pagina.navios[4]?.cargas[0]?.embalagem).toBe("Conteiner 20");
  });

  it("le cinco navios na barra com data de chegada e terminal", () => {
    const pagina = pcn("barra.html");
    expect(pagina.navios).toHaveLength(5);
    expect(pagina.navios.slice(0, 3).map((navio) => navio.data1)).toEqual([
      "2015-04-15T08:00:00-03:00",
      "2023-12-18T00:00:00-03:00",
      "2026-12-07T17:00:00-03:00",
    ]);
    const kotka = pagina.navios[2];
    expect(kotka?.duv).toBe("568582026");
    expect(kotka?.identificador).toBe("2026056858/2026");
    expect(kotka?.cargas).toHaveLength(2);
    expect(kotka?.terminal).toBe("TVV");
    expect(pagina.navios[1]?.terminal).toBe("Barra do Riacho/Portocel");
    expect(pagina.navios[0]?.terminal).toBe("São Torquato");
  });

  it("le vinte e um esperados com dois produtos", () => {
    const pagina = pcn("esperado.html");
    expect(pagina.navios).toHaveLength(21);
    const carol = pagina.navios.find((navio) => navio.navio === "MORNING CAROL");
    expect(carol?.cargas.map((carga) => carga.mercadoria)).toEqual([
      "Automovel",
      "Maquinas e equipamentos industriais",
    ]);
    expect(carol?.cargas.map((carga) => carga.unidade)).toEqual(["un", "t"]);
    expect(carol?.data1).toBe("2026-12-10T06:00:00-03:00");
  });

  it("transforma tags nos campos em texto", () => {
    const html = ler("atracado.html", "utf-8")
      .replace("MARINHA DE GUERRA.", "&lt;script&gt;alert(1)&lt;/script&gt;.")
      .replace("Vitoria.<br /><br />-", "<script>x()</script>Vitoria.<br /><br />-");
    const macae = interpretarPcn(html).navios[0];
    expect(macae?.agencia).toBe("<script>alert(1)</script>");
    expect(macae?.cais ?? "").not.toContain("<");
  });

  it("falha sem data de atualizacao ou sem colunas", () => {
    const html = ler("atracado.html", "utf-8");
    expect(() => interpretarPcn(html.replace("Última atualização", "Atualizado"))).toThrow(LayoutMudou);
    expect(() => interpretarPcn(html.replace("NAVIO", "SHIP"))).toThrow(LayoutMudou);
  });

  it("falha com linha truncada ou sem bloco do navio", () => {
    const html = ler("barra.html", "utf-8");
    const truncado = html.slice(0, html.indexOf("<tr valign='top'>") + 40);
    expect(() => interpretarPcn(truncado)).toThrow(LayoutMudou);
    expect(() => interpretarPcn(html.replace("<b>799/2026", "<i>799/2026"))).toThrow(LayoutMudou);
  });

  it("aceita pagina sem linhas", () => {
    const html = ler("barra.html", "utf-8");
    const cabecalho = `${html.slice(0, html.indexOf("<tr valign='top'>"))}</table></html>`;
    expect(interpretarPcn(cabecalho).navios).toEqual([]);
  });

  it("processa entradas patologicas em tempo curto", () => {
    const html = ler("barra.html", "utf-8");
    const inicio = performance.now();
    for (const lixo of ["<tr valign='top'>".repeat(100000), "<td".repeat(300000), "<".repeat(2000000)]) {
      try {
        interpretarPcn(html.slice(0, html.indexOf("<tr valign='top'>")) + lixo);
      } catch (erro) {
        expect(erro).toBeInstanceOf(LayoutMudou);
      }
    }
    expect(performance.now() - inicio).toBeLessThan(8000);
  });
});

describe("parser lineup", () => {
  it("le trinta linhas em tres secoes", () => {
    const linhas = lineup();
    expect(linhas).toHaveLength(30);
    expect(["atracado", "na_barra", "esperado"].map((secao) => linhas.filter((linha) => linha.secao === secao).length)).toEqual([
      6, 3, 21,
    ]);
  });

  it("preserva acentos e le datas e progresso", () => {
    const linhas = lineup();
    expect(linhas[5]?.navio).toBe("MACAÉ");
    expect(linhas[5]?.programacao).toBe("798");
    expect(linhas[5] === undefined ? null : progressoDoNavio(linhas[5])).toBeNull();
    const ethra = linhas[0];
    expect(ethra).toMatchObject({
      programacao: "2026057753",
      berco: "202",
      fundeio: "2026-12-06T22:00:00-03:00",
      atracacao: "2026-12-07T10:55:00-03:00",
      desatracacao: "2026-12-10T10:47:00-03:00",
    });
    expect(ethra?.cargas[0]?.mercadoria).toBe("Bobinas de aços inoxidáveis");
    expect(ethra?.cargas[0]?.quantidade).toBe(9664);
    expect(ethra === undefined ? null : progressoDoNavio(ethra)).toBe(59.64);
    expect(linhas.find((linha) => linha.programacao === "2026058467")?.cargas).toHaveLength(2);
  });

  it("falha sem titulo ou fora de secao", () => {
    const html = ler("lineup.html", "iso-8859-1");
    expect(() => interpretarLineup("<html>nada</html>")).toThrow(LayoutMudou);
    expect(() => interpretarLineup(html.replace("1 - Atracados", "x").replaceAll("<td>", "<td class=a>"))).toThrow(
      LayoutMudou,
    );
  });

  it("falha com campo antes da programacao ou sem navio", () => {
    expect(() =>
      interpretarLineup(
        '<title>LINEUP</title><table><tr><td>1 - Atracados</td></tr></table><span id="id_sc_field_berco_1">1</span>',
      ),
    ).toThrow(LayoutMudou);
    expect(() =>
      interpretarLineup('<title>LINEUP</title><span id="id_sc_field_ds_mercad_1">x</span>'),
    ).toThrow(LayoutMudou);
    expect(() =>
      interpretarLineup(
        '<title>LINEUP</title><table><tr><td>1 - Atracados</td></tr></table><span id="id_sc_field_nr_programacao_1">2026000001</span>',
      ),
    ).toThrow(LayoutMudou);
  });

  it("termina rapido com muitos campos sem fechamento", () => {
    const html = `<title>LINEUP</title>${'<span id="id_sc_field_navio_1">x'.repeat(20000)}`;
    const inicio = performance.now();
    try {
      interpretarLineup(html);
    } catch (erro) {
      expect(erro).toBeInstanceOf(LayoutMudou);
    }
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it("calcula progresso nulo sem carga", () => {
    const navio: NavioLineup = {
      secao: "atracado",
      programacao: "1",
      berco: null,
      navio: "X",
      situacaoProgramacao: null,
      fundeio: null,
      atracacao: null,
      desatracacao: null,
      agencia: null,
      cargas: [],
    };
    expect(progressoDoNavio(navio)).toBeNull();
  });
});

describe("parser JSON", () => {
  it("le dezoito bercos com posicao", () => {
    const bercos = interpretarBercosAgora(ler("painel.json", "utf-8"));
    expect(bercos).toHaveLength(18);
    const porCodigo = new Map(bercos.map((berco) => [berco.codigo, berco]));
    expect(porCodigo.get("102")).toMatchObject({
      status: "atracado",
      navio: "MACAÉ",
      inicio: "2026-12-09T07:00:00-03:00",
    });
    expect(porCodigo.get("101")).toMatchObject({ status: "disponivel", atracacao: null, terminal: "Vitória" });
    expect(porCodigo.get("203")?.terminal).toBe("TVV");
    expect(porCodigo.get("906")?.terminal).toBe("Outros");
    expect(porCodigo.get("101")?.x).not.toBeNull();
    expect(bercos.filter((berco) => berco.status === "disponivel")).toHaveLength(11);
  });

  it("le vinte e um eventos de agenda", () => {
    const eventos = interpretarAgenda(ler("agenda.json", "utf-8"));
    expect(eventos).toHaveLength(21);
    expect(new Set(eventos.map((evento) => evento.tipo))).toEqual(new Set(["atracacao"]));
    expect(eventos[0]).toEqual({
      berco: "101",
      inicio: "2026-12-08T09:10:00-03:00",
      fim: "2026-12-09T07:40:00-03:00",
      tipo: "atracacao",
      descricao: "ISLAND ENFORCER (REB)",
    });
  });

  it("falha com json invalido ou sem chaves", () => {
    expect(() => carregarJson("{nao e json")).toThrow(LayoutMudou);
    expect(() => carregarJson("[1, 2]")).toThrow(LayoutMudou);
    expect(() => interpretarBercosAgora(JSON.stringify({ resumo: {} }))).toThrow(LayoutMudou);
    expect(() => interpretarBercosAgora(JSON.stringify({ bercos: [{ cd_berco: "1" }], pontos: [] }))).toThrow(
      LayoutMudou,
    );
    expect(() => interpretarAgenda(JSON.stringify({ bercos: [], eventos: "x" }))).toThrow(LayoutMudou);
    expect(() => interpretarAgenda(JSON.stringify({ bercos: [], eventos: [{ cd_berco: "1" }] }))).toThrow(
      LayoutMudou,
    );
  });

  it("falha com status de berco ou tipo de evento desconhecido", () => {
    const painel = { bercos: [{ cd_berco: "1", ds_berco: "1 - X", status: "VOANDO" }], pontos: [] };
    expect(() => interpretarBercosAgora(JSON.stringify(painel))).toThrow(LayoutMudou);
    const evento = { cd_berco: "1", dt_inicio: "2026-12-09 07:00:00", tipo: "OUTRO" };
    expect(() => interpretarAgenda(JSON.stringify({ bercos: [], eventos: [evento] }))).toThrow(LayoutMudou);
  });

  it("le manutencao e indisponibilidade", () => {
    const itens = [
      { cd_berco: "1", ds_berco: "1 - X", status: "MANUTENCAO", cd_porto: "1" },
      { cd_berco: "2", ds_berco: "2 - Y", status: "INDISPONIVEL", cd_porto: "1" },
    ];
    const bercos = interpretarBercosAgora(JSON.stringify({ bercos: itens, pontos: [{ x: 1 }] }));
    expect(bercos.map((berco) => berco.status)).toEqual(["manutencao", "indisponivel"]);
    expect(bercos[0]?.x).toBeNull();
    const eventos = [
      { cd_berco: "1", dt_inicio: "2026-12-09 07:00:00", tipo: "MANUTENCAO" },
      { cd_berco: "1", dt_inicio: "2026-12-09 08:00:00", tipo: "INDISPONIBILIDADE" },
    ];
    const resultado = interpretarAgenda(JSON.stringify({ bercos: [], eventos }));
    expect(resultado.map((evento) => evento.tipo)).toEqual(["manutencao", "indisponivel"]);
    expect(resultado[0]?.fim).toBeNull();
  });

  it("nao polui objetos com chaves perigosas", () => {
    const bruto =
      '{"bercos":[{"cd_berco":"1","ds_berco":"1 - X","status":"DISPONIVEL","cd_porto":"1","__proto__":{"polui":true},"constructor":"x","prototype":"y"}],"pontos":[{"__proto__":{"x":5}}]}';
    const bercos = interpretarBercosAgora(bruto);
    expect(bercos).toHaveLength(1);
    expect(bercos[0]?.x).toBeNull();
    expect(({} as Record<string, unknown>)["polui"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["x"]).toBeUndefined();
  });

  it("descarta numeros nao finitos nas posicoes", () => {
    const bruto =
      '{"bercos":[{"cd_berco":"1","ds_berco":"1 - X","status":"DISPONIVEL","cd_porto":"1"}],"pontos":[{"cd_berco":"1","x":1e400,"y":"NaN"}]}';
    const bercos = interpretarBercosAgora(bruto);
    expect(bercos[0]?.x).toBeNull();
    expect(bercos[0]?.y).toBeNull();
  });
});
