import { describe, expect, it } from "vitest";
import { ITERACOES_PBKDF2, MAXIMO_ITERACOES_PBKDF2, MINIMO_ITERACOES_PBKDF2 } from "../../src/constantes.ts";
import { criarCredencial } from "../../src/senha.ts";
import { ConfiguracaoInvalida, carregarUsuarios, paraArmazenado } from "../../src/usuarios.ts";

describe("iteracoes do PBKDF2", () => {
  it("usa dez mil iteracoes por padrao e como minimo", () => {
    expect(ITERACOES_PBKDF2).toBe(10000);
    expect(MINIMO_ITERACOES_PBKDF2).toBe(10000);
    expect(MAXIMO_ITERACOES_PBKDF2).toBeGreaterThanOrEqual(ITERACOES_PBKDF2);
  });

  it("recusa criar credencial abaixo do minimo ou nao inteira", async () => {
    await expect(criarCredencial("uma-senha-bem-longa", 9999)).rejects.toThrow(RangeError);
    await expect(criarCredencial("uma-senha-bem-longa", 1)).rejects.toThrow(RangeError);
    await expect(criarCredencial("uma-senha-bem-longa", 10000.5)).rejects.toThrow(RangeError);
    await expect(criarCredencial("uma-senha-bem-longa", Number.NaN)).rejects.toThrow(RangeError);
  });

  it("aceita criar credencial no minimo", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa", MINIMO_ITERACOES_PBKDF2);
    expect(credencial.iteracoes).toBe(MINIMO_ITERACOES_PBKDF2);
  });

  it("recusa usuarios fora da faixa de iteracoes", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa");
    const bom = paraArmazenado("ney", credencial, false);
    for (const iteracoes of [
      0,
      9999,
      MAXIMO_ITERACOES_PBKDF2 + 1,
      10000.5,
      "10000",
      null,
      Number.MAX_SAFE_INTEGER,
    ]) {
      expect(() => carregarUsuarios(JSON.stringify([{ ...bom, iteracoes }]))).toThrow(ConfiguracaoInvalida);
    }
  });

  it("aceita usuarios nos limites da faixa", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa");
    const bom = paraArmazenado("ney", credencial, false);
    for (const iteracoes of [MINIMO_ITERACOES_PBKDF2, MAXIMO_ITERACOES_PBKDF2]) {
      expect(carregarUsuarios(JSON.stringify([{ ...bom, iteracoes }])).size).toBe(1);
    }
  });
});
