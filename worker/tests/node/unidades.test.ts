import { describe, expect, it } from "vitest";
import { deBase64, deBase64Url, paraBase64, paraBase64Url } from "../../src/codificacao.ts";
import { contarCaracteres, normalizarUsuario, removerControles, truncar } from "../../src/normalizar.ts";
import {
  criarCredencial,
  derivarHash,
  gastarHashSemUsuario,
  iguaisEmTempoConstante,
  verificarSenha,
} from "../../src/senha.ts";
import { ConfiguracaoInvalida, carregarUsuarios, paraArmazenado } from "../../src/usuarios.ts";

describe("PBKDF2 e comparacao", () => {
  it("segue o vetor de teste conhecido do PBKDF2-HMAC-SHA256", async () => {
    const hash = await derivarHash("password", new TextEncoder().encode("salt"), 1);
    expect(Buffer.from(hash).toString("hex")).toBe(
      "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b",
    );
  });

  it("cria credencial com sal aleatorio de 16 bytes, hash de 32 e 100000 iteracoes", async () => {
    const a = await criarCredencial("uma-senha-bem-longa");
    const b = await criarCredencial("uma-senha-bem-longa");
    expect(a.sal).toHaveLength(16);
    expect(a.hash).toHaveLength(32);
    expect(a.iteracoes).toBe(100000);
    expect(paraBase64(a.sal)).not.toBe(paraBase64(b.sal));
    expect(paraBase64(a.hash)).not.toBe(paraBase64(b.hash));
  });

  it("verifica a senha certa e recusa a errada", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa");
    expect(await verificarSenha("uma-senha-bem-longa", credencial)).toBe(true);
    expect(await verificarSenha("uma-senha-bem-longb", credencial)).toBe(false);
  });

  it("gasta hash sem usuario e sempre recusa", async () => {
    expect(await gastarHashSemUsuario("qualquer")).toBe(false);
  });

  it("compara em tempo constante tratando tamanhos diferentes como diferentes", () => {
    expect(iguaisEmTempoConstante(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
    expect(iguaisEmTempoConstante(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
    expect(iguaisEmTempoConstante(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
    expect(iguaisEmTempoConstante(new Uint8Array([]), new Uint8Array([]))).toBe(true);
  });
});

describe("normalizacao e codificacao", () => {
  it("apara, aplica NFKC e usa minusculas", () => {
    expect(normalizarUsuario("  NEY ")).toBe("ney");
    expect(normalizarUsuario("Ｎｅｙ")).toBe("ney");
    expect(normalizarUsuario(" Ney　")).toBe("ney");
  });

  it("conta e trunca por caractere e remove controles", () => {
    expect(contarCaracteres("a😀b")).toBe(3);
    expect(truncar("a😀bc", 2)).toBe("a😀");
    expect(removerControles("a\r\nb\u0000c d")).toBe("abcd");
  });

  it("decodifica base64 e base64url de forma estrita", () => {
    expect(deBase64(paraBase64(new Uint8Array([1, 2, 3, 4])))).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(deBase64("AAA")).toBeNull();
    expect(deBase64("AA=A")).toBeNull();
    expect(deBase64("AAAB")).not.toBeNull();
    expect(deBase64Url(paraBase64Url(new Uint8Array([251, 255, 254])))).toEqual(
      new Uint8Array([251, 255, 254]),
    );
    expect(deBase64Url("AAA=")).toBeNull();
    expect(deBase64Url("A")).toBeNull();
    expect(deBase64Url("AB")).toBeNull();
    expect(deBase64Url("a+b/")).toBeNull();
  });
});

describe("lista de usuarios", () => {
  it("aceita lista valida e vazia", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa");
    const item = paraArmazenado("ney", credencial, true);
    const mapa = carregarUsuarios(JSON.stringify([item]));
    expect(mapa.get("ney")?.admin).toBe(true);
    expect(carregarUsuarios("[]").size).toBe(0);
  });

  it("recusa configuracao invalida", async () => {
    const credencial = await criarCredencial("uma-senha-bem-longa");
    const bom = paraArmazenado("ney", credencial, false);
    const invalidos = [
      undefined,
      "",
      "nao-json",
      "{}",
      JSON.stringify([{ ...bom, extra: 1 }]),
      JSON.stringify([{ ...bom, iteracoes: 1000 }]),
      JSON.stringify([{ ...bom, hash: "AAAA" }]),
      JSON.stringify([{ ...bom, sal: "AAAA" }]),
      JSON.stringify([{ ...bom, admin: "sim" }]),
      JSON.stringify([{ ...bom, usuario: "Ney" }]),
      JSON.stringify([{ ...bom, usuario: "" }]),
      JSON.stringify([{ ...bom, usuario: "u".repeat(65) }]),
      JSON.stringify([bom, bom]),
      JSON.stringify([null]),
    ];
    for (const bruto of invalidos) {
      expect(() => carregarUsuarios(bruto)).toThrow(ConfiguracaoInvalida);
    }
  });
});
