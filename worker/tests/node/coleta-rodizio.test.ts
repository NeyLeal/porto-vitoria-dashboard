import { describe, expect, it } from "vitest";
import { PRIORIDADE_INICIAL, escolherFonte } from "../../src/coleta/rodizio.ts";

const IDS = ["atracados", "barra", "esperados", "lineup", "bercos_agora", "bercos_agenda"];

describe("escolha da fonte da vez", () => {
  it("segue a ordem normal quando todas as fontes ja tem dados", () => {
    for (let ponteiro = 0; ponteiro < 6; ponteiro += 1) {
      expect(escolherFonte(IDS, ponteiro, false, new Set())).toEqual({ indice: ponteiro, extra: false });
    }
  });

  it("le as fontes de navios primeiro quando nunca foram lidas", () => {
    const sem = new Set(IDS);
    expect(escolherFonte(IDS, 0, false, sem)).toEqual({ indice: 0, extra: false });
    expect(escolherFonte(IDS, 1, false, new Set(IDS.slice(1)))).toEqual({ indice: 1, extra: false });
  });

  it("repete uma fonte de navios sem dados, uma vez por ciclo", () => {
    const sem = new Set(["atracados", "lineup"]);
    expect(escolherFonte(IDS, 3, false, sem)).toEqual({ indice: 0, extra: true });
    expect(escolherFonte(IDS, 3, true, sem)).toEqual({ indice: 3, extra: false });
  });

  it("nao usa prioridade para fontes fora da lista", () => {
    expect(PRIORIDADE_INICIAL).toEqual(["atracados", "barra", "esperados"]);
    expect(escolherFonte(IDS, 2, false, new Set(["bercos_agora"]))).toEqual({ indice: 2, extra: false });
  });

  it("aceita lista com uma fonte so", () => {
    expect(escolherFonte(["atracados"], 5, false, new Set(["atracados"]))).toEqual({ indice: 0, extra: false });
  });
});
