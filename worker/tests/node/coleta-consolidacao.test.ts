import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { comporAgora, VERSAO_AGORA } from "../../src/coleta/composicao.ts";
import {
  LIMITE_DIAS_NA_BARRA,
  montarCorpo,
  montarMovimentacao,
  montarNavios,
  programacaoDaDuv,
} from "../../src/coleta/consolidacao.ts";
import { interpretarAgenda, interpretarBercosAgora } from "../../src/coleta/parserJson.ts";
import { interpretarLineup } from "../../src/coleta/parserLineup.ts";
import { interpretarPcn } from "../../src/coleta/parserPcn.ts";
import type { Carga, CargaLineup, DadosFontes, NavioLineup, StatusPorFonte } from "../../src/coleta/tipos.ts";

const AMOSTRAS = join(import.meta.dirname, "..", "amostras");
const AGORA = new Date("2026-12-09T10:30:00-03:00");
const TODOS_OK: StatusPorFonte = {
  atracados: "ok",
  barra: "ok",
  esperados: "ok",
  lineup: "ok",
  bercos_agora: "ok",
  bercos_agenda: "ok",
};

interface CorpoAgora {
  fonte_atualizada_em: string | null;
  resumo: Record<string, number>;
  bercos: { codigo: string }[];
  agenda_bercos: { berco: string; inicio: string; descricao: string | null }[];
  navios: {
    duv: string | null;
    situacao: string;
    programacao: string | null;
    progresso_pct: number | null;
    saida_prevista: string | null;
    atracou_em: string | null;
    chegada_barra: string | null;
    conferencias: unknown[];
    movimentacao: {
      total: number;
      movimentado: number;
      restante: number;
      progresso_pct: number;
      cargas: { movimentado: number | null }[];
    } | null;
  }[];
  fontes: Record<string, string>;
}

function ler(nome: string, codificacao: string): string {
  return new TextDecoder(codificacao).decode(readFileSync(join(AMOSTRAS, nome)));
}

function dadosDasAmostras(agenda: string = ler("agenda.json", "utf-8")): DadosFontes {
  return {
    atracados: interpretarPcn(ler("atracado.html", "utf-8")),
    barra: interpretarPcn(ler("barra.html", "utf-8")),
    esperados: interpretarPcn(ler("esperado.html", "utf-8")),
    lineup: interpretarLineup(ler("lineup.html", "iso-8859-1")),
    bercos_agora: interpretarBercosAgora(ler("painel.json", "utf-8")),
    bercos_agenda: interpretarAgenda(agenda),
  };
}

function corpo(dados: DadosFontes, status: StatusPorFonte = TODOS_OK): CorpoAgora {
  return JSON.parse(montarCorpo(dados, status, AGORA)) as CorpoAgora;
}

function cargaLineup(quantidade: number | null, pct: number | null, operador: string | null = null): CargaLineup {
  return { operador, mercadoria: "Aço", quantidade, progressoPct: pct };
}

function linha(...cargas: CargaLineup[]): NavioLineup {
  return {
    secao: "atracado",
    programacao: "2026000001",
    berco: null,
    navio: "X",
    situacaoProgramacao: null,
    fundeio: null,
    atracacao: null,
    desatracacao: null,
    agencia: null,
    cargas,
  };
}

function cargasPcn(...unidades: (string | null)[]): Carga[] {
  return unidades.map((unidade) => ({
    operacao: "embarque",
    mercadoria: null,
    quantidade: 1,
    unidade,
    embalagem: null,
  }));
}

describe("consolidacao", () => {
  it("deriva a programacao da DUV", () => {
    expect(programacaoDaDuv("528472026")).toBe("2026052847");
    expect(programacaoDaDuv("798")).toBeNull();
    expect(programacaoDaDuv(null)).toBeNull();
  });

  it("monta o corpo das amostras", () => {
    const agora = corpo(dadosDasAmostras());
    expect(agora.fonte_atualizada_em).toBe("2026-12-09T10:11:02-03:00");
    expect(agora.resumo).toMatchObject({ atracados: 6, na_barra: 3, esperados: 21, bercos_disponiveis: 11 });
    expect(agora.bercos).toHaveLength(18);
    expect(agora.agenda_bercos).toHaveLength(21);
    expect(agora.fontes).toEqual({ ...TODOS_OK, sce: "sem_credencial" });
  });

  it("marca cada navio com conferencias vazias", () => {
    const agora = corpo(dadosDasAmostras());
    expect(agora.navios.length).toBeGreaterThan(0);
    expect(agora.navios.every((navio) => navio.conferencias.length === 0)).toBe(true);
  });

  it("mantem navios sem duplicidade e ordenados por situacao", () => {
    const { navios } = corpo(dadosDasAmostras());
    const chaves = navios.map((navio) => navio.duv);
    expect(new Set(chaves).size).toBe(chaves.length);
    const ordem = ["atracado", "na_barra", "esperado"];
    const indices = navios.map((navio) => ordem.indexOf(navio.situacao));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
  });

  it("enriquece atracados com o lineup", () => {
    const { navios } = corpo(dadosDasAmostras());
    const ethra = navios.find((navio) => navio.programacao === "2026057753");
    expect(ethra?.progresso_pct).toBe(59.64);
    expect(ethra?.saida_prevista).toBe("2026-12-10T10:47:00-03:00");
    expect(ethra?.atracou_em).toBe("2026-12-07T10:55:00-03:00");
    expect(ethra?.movimentacao).toMatchObject({ total: 9664, movimentado: 5764, restante: 3900, progresso_pct: 59.64 });
    expect(ethra?.movimentacao?.cargas[0]?.movimentado).toBe(5764);
  });

  it("descarta navios na barra com mais de sessenta dias", () => {
    const { navios } = corpo(dadosDasAmostras());
    const limite = AGORA.getTime() - LIMITE_DIAS_NA_BARRA * 86400000;
    const naBarra = navios.filter((navio) => navio.situacao === "na_barra");
    expect(naBarra.length).toBeGreaterThan(0);
    for (const navio of naBarra) {
      expect(Date.parse(navio.chegada_barra ?? "")).toBeGreaterThanOrEqual(limite);
    }
    expect(dadosDasAmostras().barra?.navios.length).toBeGreaterThan(naBarra.length);
  });

  it("ordena a agenda sem cortar eventos distantes", () => {
    const bruto = JSON.parse(ler("agenda.json", "utf-8")) as { eventos: Record<string, unknown>[] };
    const modelo = bruto.eventos[0] ?? {};
    bruto.eventos.push(
      { ...modelo, dt_inicio: "2026-12-25 08:00:00", dt_fim: "2026-12-26 08:00:00" },
      { ...modelo, dt_inicio: "2026-12-20 08:00:00", dt_fim: "2026-12-21 08:00:00" },
    );
    const { agenda_bercos: agenda } = corpo(dadosDasAmostras(JSON.stringify(bruto)));
    expect(agenda).toHaveLength(23);
    expect(agenda.some((evento) => evento.inicio.startsWith("2026-12-25"))).toBe(true);
    expect(agenda.some((evento) => evento.inicio.startsWith("2026-12-20"))).toBe(true);
    const chaves = agenda.map((evento) => `${evento.berco}|${evento.inicio}|${evento.descricao ?? ""}`);
    expect(chaves).toEqual([...chaves].sort());
  });

  it("usa dados anteriores quando uma fonte falha", () => {
    const falha: StatusPorFonte = { ...TODOS_OK, lineup: "falhou", esperados: "layout_mudou" };
    const agora = corpo(dadosDasAmostras(), falha);
    expect(agora.fontes["lineup"]).toBe("falhou");
    expect(agora.fontes["esperados"]).toBe("layout_mudou");
    expect(agora.resumo["esperados"]).toBe(21);
    expect(agora.navios.find((navio) => navio.programacao === "2026057753")?.progresso_pct).toBe(59.64);
  });

  it("gera listas vazias sem dados de uma fonte", () => {
    const dados = dadosDasAmostras();
    delete dados.esperados;
    delete dados.lineup;
    delete dados.bercos_agora;
    delete dados.bercos_agenda;
    const agora = corpo(dados, { ...TODOS_OK, esperados: "falhou" });
    expect(agora.resumo["esperados"]).toBe(0);
    expect(agora.bercos).toEqual([]);
    expect(agora.agenda_bercos).toEqual([]);
    expect(montarNavios(dados, AGORA)).toHaveLength(agora.navios.length);
  });
});

describe("movimentacao", () => {
  it("soma e pondera duas cargas", () => {
    const resultado = montarMovimentacao(linha(cargaLineup(1000, 50), cargaLineup(3000, 10)), cargasPcn("t", "t"));
    expect(resultado).toMatchObject({ total: 4000, movimentado: 800, restante: 3200, progresso_pct: 20, unidade: "t" });
  });

  it("trata carga sem percentual, sem quantidade, acima de cem e zerada", () => {
    const resultado = montarMovimentacao(
      linha(cargaLineup(500, null), cargaLineup(null, 40), cargaLineup(200, 130), cargaLineup(0, 50)),
      cargasPcn("t"),
    );
    const [semPercentual, semQuantidade, acima, zerada] = resultado?.cargas ?? [];
    expect(semPercentual).toMatchObject({ total: 500, movimentado: null, restante: null });
    expect(semQuantidade).toMatchObject({ total: null, progresso_pct: 40 });
    expect(acima).toMatchObject({ movimentado: 200, restante: 0, progresso_pct: 100 });
    expect(zerada?.total).toBeNull();
    expect(resultado?.total).toBe(200);
    expect(resultado?.movimentado).toBe(200);
  });

  it("deixa a unidade nula com unidades mistas ou ausentes", () => {
    const base = linha(cargaLineup(10, 50), cargaLineup(20, 50));
    expect(montarMovimentacao(base, cargasPcn("t", "un"))?.unidade).toBeNull();
    expect(montarMovimentacao(base, cargasPcn(null))?.unidade).toBeNull();
  });

  it("retorna nulo sem carga valida", () => {
    expect(montarMovimentacao(linha(cargaLineup(null, 50), cargaLineup(10, null)), cargasPcn("t"))).toBeNull();
    expect(montarMovimentacao(linha(), [])).toBeNull();
  });

  it("normaliza o operador", () => {
    const resultado = montarMovimentacao(
      linha(cargaLineup(10, 50, "MULTILIFT LOGISTICA LTDA 12.345.678/0001-90.")),
      cargasPcn("t"),
    );
    expect(resultado?.cargas[0]).toMatchObject({ operador: "MULTILIFT LOGISTICA LTDA" });
  });

  it("arredonda o movimentado pelo meio para o par", () => {
    const resultado = montarMovimentacao(linha(cargaLineup(1000, 0.25)), cargasPcn("t"));
    expect(resultado?.movimentado).toBe(2);
    expect(resultado?.progresso_pct).toBe(0.2);
  });
});

describe("composicao", () => {
  it("compoe a versao e os horarios no inicio do corpo", () => {
    const final = comporAgora('{"resumo":{}}', "2026-12-09T10:30:00-03:00", "2026-12-09T10:35:00-03:00");
    expect(VERSAO_AGORA).toBe(2);
    expect(JSON.parse(final)).toEqual({
      versao: 2,
      coletado_em: "2026-12-09T10:30:00-03:00",
      verificado_em: "2026-12-09T10:35:00-03:00",
      resumo: {},
    });
  });
});
