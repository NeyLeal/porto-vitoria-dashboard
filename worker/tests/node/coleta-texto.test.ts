import { describe, expect, it } from "vitest";
import { removerControles } from "../../src/normalizar.ts";
import {
  dataBrParaIso,
  dataDoDia,
  dataServidorParaIso,
  datasBrParaIso,
  emMilissegundos,
  paraIso,
} from "../../src/coleta/tempo.ts";
import {
  MAXIMO_TEXTO,
  chaveNome,
  decimalFinito,
  normalizarEmpresa,
  numero,
  ouNulo,
  quantidadeEUnidade,
  semAcentos,
  semPontoFinal,
  terminalPorCais,
  textoLimpo,
} from "../../src/coleta/texto.ts";

describe("texto", () => {
  it("remove tags e decodifica entidades", () => {
    expect(textoLimpo("<b>A&amp;B</b> &lt;x&gt; &#65;&#x42; &eacute;")).toBe("A&B <x> AB é");
  });

  it("trata marcadores de ausência como nulo", () => {
    for (const ausente of ["", "-", ".", "-/", "/", "   "]) {
      expect(ouNulo(ausente)).toBeNull();
    }
    expect(ouNulo(null)).toBeNull();
    expect(ouNulo(undefined)).toBeNull();
  });

  it("colapsa espaços e remove controles e caracteres de formatação", () => {
    expect(ouNulo("  A \t\n  B  ")).toBe("A B");
    expect(ouNulo("A‮B​C\u0000D")).toBe("ABCD");
    expect(removerControles("x y z­w")).toBe("xyzw");
  });

  it("trunca textos acima do limite", () => {
    expect(ouNulo("a".repeat(MAXIMO_TEXTO + 50))).toHaveLength(MAXIMO_TEXTO);
  });

  it("remove ponto final", () => {
    expect(semPontoFinal("Santos.")).toBe("Santos");
    expect(semPontoFinal(null)).toBeNull();
  });

  it("normaliza empresas", () => {
    expect(normalizarEmpresa("MSC BRASIL LTDA.")).toBe("MSC BRASIL LTDA");
    expect(normalizarEmpresa("12345")).toBeNull();
    expect(normalizarEmpresa(null)).toBeNull();
  });

  it("converte números no formato brasileiro", () => {
    expect(numero("1.234.567")).toBe(1234567);
    expect(numero("12,5")).toBe(12.5);
    expect(numero("9.664")).toBe(9664);
    expect(numero("abc")).toBeNull();
    expect(numero(null)).toBeNull();
  });

  it("recusa números não finitos", () => {
    expect(numero("1e400")).toBeNull();
    expect(decimalFinito("Infinity")).toBeNull();
    expect(decimalFinito("NaN")).toBeNull();
    expect(decimalFinito(Number.POSITIVE_INFINITY)).toBeNull();
    expect(decimalFinito(Number.NaN)).toBeNull();
    expect(decimalFinito("1e5")).toBeNull();
    expect(decimalFinito(" 3.5 ")).toBe(3.5);
    expect(decimalFinito({})).toBeNull();
  });

  it("separa quantidade e unidade", () => {
    expect(quantidadeEUnidade("9.664 TON")).toEqual({ quantidade: 9664, unidade: "ton" });
    expect(quantidadeEUnidade("sem numero")).toEqual({ quantidade: null, unidade: null });
  });

  it("gera chaves sem acento", () => {
    expect(semAcentos("Vitória")).toBe("vitoria");
    expect(chaveNome("  TVV   Cais ")).toBe("tvv cais");
    expect(chaveNome(null)).toBe("");
  });

  it("mapeia cais para terminal", () => {
    expect(terminalPorCais("cais inexistente")).toBe("Outros");
    expect(terminalPorCais(null)).toBe("Outros");
  });

  it("processa entrada patológica em tempo curto", () => {
    const inicio = performance.now();
    textoLimpo("<".repeat(500000));
    textoLimpo("&".repeat(500000));
    textoLimpo("<a".repeat(250000));
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
});

describe("tempo", () => {
  it("converte datas brasileiras para o fuso fixo", () => {
    expect(dataBrParaIso("10/12/2026 08:30")).toBe("2026-12-10T08:30:00-03:00");
    expect(dataBrParaIso("10/12/2026 08:30:15")).toBe("2026-12-10T08:30:15-03:00");
  });

  it("recusa datas impossíveis", () => {
    expect(dataBrParaIso("31/02/2026 10:00")).toBeNull();
    expect(dataBrParaIso("10/13/2026 10:00")).toBeNull();
    expect(dataBrParaIso("10/12/0000 10:00")).toBeNull();
    expect(dataBrParaIso("10/12/2026 25:00")).toBeNull();
    expect(dataBrParaIso("")).toBeNull();
    expect(dataBrParaIso(null)).toBeNull();
    expect(dataBrParaIso("sem data")).toBeNull();
  });

  it("converte datas do servidor", () => {
    expect(dataServidorParaIso("2026-12-10 08:30:00")).toBe("2026-12-10T08:30:00-03:00");
    expect(dataServidorParaIso("2026-02-30 08:30:00")).toBeNull();
    expect(dataServidorParaIso(null)).toBeNull();
  });

  it("lista várias datas de um texto", () => {
    expect(datasBrParaIso("de 10/12/2026 08:00 a 11/12/2026 09:00")).toEqual([
      "2026-12-10T08:00:00-03:00",
      "2026-12-11T09:00:00-03:00",
    ]);
  });

  it("formata e mede momentos", () => {
    const momento = new Date("2026-12-10T12:00:00-03:00");
    expect(paraIso(momento)).toBe("2026-12-10T12:00:00-03:00");
    expect(dataDoDia(momento)).toBe("2026-12-10");
    expect(emMilissegundos("2026-12-10T12:00:00-03:00")).toBe(momento.getTime());
  });

  it("processa texto longo de datas em tempo curto", () => {
    const inicio = performance.now();
    datasBrParaIso("11/11/2026 ".repeat(100000));
    dataBrParaIso("1".repeat(500000));
    expect(performance.now() - inicio).toBeLessThan(3000);
  });
});
