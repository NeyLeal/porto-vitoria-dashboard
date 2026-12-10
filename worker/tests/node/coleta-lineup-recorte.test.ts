import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FONTES, decodificar } from "../../src/coleta/fontes.ts";
import { interpretarLineup, interpretarLineupRecortado, recortarLineup } from "../../src/coleta/parserLineup.ts";
import { LayoutMudou } from "../../src/coleta/tipos.ts";

const AMOSTRAS = join(import.meta.dirname, "..", "amostras");
const INICIO = "<td>1 - Atracados</td>";
const FIM = 'id="nmsc_iframe_liga_DL_Lineup"';

function documento(): string {
  return decodificar(readFileSync(join(AMOSTRAS, "lineup.html")), "iso-8859-1");
}

describe("recorte do lineup", () => {
  it("gera o mesmo resultado do documento inteiro com a amostra real", () => {
    const html = documento();
    const inteiro = interpretarLineup(html);
    expect(inteiro.length).toBeGreaterThan(20);
    expect(interpretarLineupRecortado(html)).toEqual(inteiro);
  });

  it("e usado pela fonte do lineup e gera o mesmo resultado", () => {
    const html = documento();
    const fonte = FONTES.find((item) => item.id === "lineup");
    expect(fonte?.interpretar(html)).toEqual(interpretarLineup(html));
  });

  it("reduz o texto lido a parte util da tabela", () => {
    const html = documento();
    const recorte = recortarLineup(html);
    expect(recorte.startsWith(INICIO)).toBe(true);
    expect(recorte.length).toBeLessThan(html.length * 0.8);
    expect(recorte).not.toContain(FIM);
  });

  it("falha quando falta o marcador de inicio, de fim ou o titulo", () => {
    const html = documento();
    expect(() => interpretarLineupRecortado(html.replace(INICIO, "<td>x</td>"))).toThrow(LayoutMudou);
    expect(() => interpretarLineupRecortado(html.replace(FIM, 'id="outro"'))).toThrow(LayoutMudou);
    expect(() => interpretarLineupRecortado(html.replace("<TITLE>LINEUP</TITLE>", "<TITLE>X</TITLE>"))).toThrow(LayoutMudou);
    expect(() => interpretarLineupRecortado("<html>nada</html>")).toThrow(LayoutMudou);
  });

  it("falha quando um marcador aparece duas vezes, sem cair no documento inteiro", () => {
    const html = documento();
    const aberta = html.replace(INICIO, `${INICIO}${INICIO}`);
    expect(() => interpretarLineupRecortado(aberta)).toThrow(LayoutMudou);
    expect(() => interpretarLineupRecortado(html.replace(FIM, `${FIM} ${FIM}`))).toThrow(LayoutMudou);
    expect(() => interpretarLineupRecortado(html.replace("<TITLE>LINEUP</TITLE>", "<TITLE>LINEUP</TITLE><TITLE>LINEUP</TITLE>"))).toThrow(
      LayoutMudou,
    );
    expect(interpretarLineup(aberta).length).toBeGreaterThan(0);
  });

  it("ignora marcadores falsos antes do inicio e depois do fim", () => {
    const html = documento();
    const falso = '<span id="id_sc_field_nr_programacao_1">9999999999</span>';
    const alterado = html.replace(INICIO, `${falso}${INICIO}`).replace(FIM, `${FIM} ${falso}`);
    expect(interpretarLineupRecortado(alterado)).toEqual(interpretarLineup(html));
  });

  it("aplica a mesma normalizacao de texto do parser", () => {
    const html = documento();
    const inteiro = interpretarLineup(html);
    for (const linha of interpretarLineupRecortado(html)) {
      for (const texto of [linha.navio, linha.agencia, linha.berco]) {
        expect(texto === null || !/[\p{Cc}\p{Cf}]/u.test(texto)).toBe(true);
      }
    }
    expect(interpretarLineupRecortado(html)).toEqual(inteiro);
  });

  it("le uma pagina enorme com campos repetidos em tempo curto, sem retrocesso", () => {
    const html = documento();
    const lixo = `id="id_sc_field_${"a".repeat(50000)}`;
    const alterado = html.replace(INICIO, `${INICIO}${lixo}`);
    const inicio = Date.now();
    expect(interpretarLineupRecortado(alterado).length).toBe(interpretarLineup(html).length);
    expect(Date.now() - inicio).toBeLessThan(1000);
  });
});
