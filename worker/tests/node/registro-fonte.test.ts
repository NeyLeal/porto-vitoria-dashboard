import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ_SRC = join(import.meta.dirname, "..", "..", "src");

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) =>
    entrada.isDirectory() ? arquivos(join(pasta, entrada.name)) : entrada.name.endsWith(".ts") ? [join(pasta, entrada.name)] : [],
  );
}

describe("saida de log", () => {
  it("so o registro escreve no console", () => {
    const usos = arquivos(RAIZ_SRC)
      .filter((arquivo) => relative(RAIZ_SRC, arquivo) !== "registro.ts")
      .filter((arquivo) => /\bconsole\s*\./.test(readFileSync(arquivo, "utf8")))
      .map((arquivo) => relative(RAIZ_SRC, arquivo));
    expect(usos).toEqual([]);
  });

  it("o registro nao usa console fora dos tres niveis", () => {
    const texto = readFileSync(join(RAIZ_SRC, "registro.ts"), "utf8");
    const metodos = [...texto.matchAll(/\bconsole\.(\w+)/g)].map((achado) => achado[1]);
    expect(new Set(metodos)).toEqual(new Set(["log", "error", "warn"]));
  });
});
