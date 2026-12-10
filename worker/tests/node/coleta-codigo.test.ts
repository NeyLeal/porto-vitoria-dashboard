import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PASTA = join(import.meta.dirname, "..", "..", "src", "coleta");
const SEGREDOS = ["USUARIO_PORTO", "SENHA_PORTO", "SESSAO_CHAVE", "USUARIOS", "env."];

describe("codigo da coleta", () => {
  it("nao referencia segredos nem o ambiente do Worker", () => {
    const arquivos = readdirSync(PASTA).filter((nome) => nome.endsWith(".ts"));
    expect(arquivos.length).toBeGreaterThan(5);
    for (const arquivo of arquivos) {
      const texto = readFileSync(join(PASTA, arquivo), "utf8");
      for (const segredo of SEGREDOS) {
        expect(texto, `${arquivo} ${segredo}`).not.toContain(segredo);
      }
    }
  });

  it("nao registra corpo de resposta no log", () => {
    const registro = readFileSync(join(PASTA, "..", "registro.ts"), "utf8");
    expect(registro).not.toMatch(/corpo|body|conteudo|headers|cookie/i);
  });

  it("nao tem comentarios nem supressoes de analise", () => {
    const arquivos = readdirSync(PASTA).filter((nome) => nome.endsWith(".ts"));
    for (const arquivo of arquivos) {
      const texto = readFileSync(join(PASTA, arquivo), "utf8");
      expect(texto, arquivo).not.toMatch(/^\s*(\/\/|\/\*|\*)/m);
      expect(texto, arquivo).not.toMatch(/eslint-disable|@ts-ignore|@ts-expect-error/);
    }
  });
});