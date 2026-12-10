import { describe, expect, it } from "vitest";
import { executar } from "../../scripts/usuario.ts";
import type { Dependencias } from "../../scripts/usuario.ts";
import { MINIMO_SENHA_CADASTRO } from "../../src/constantes.ts";
import { carregarUsuarios } from "../../src/usuarios.ts";
import { verificarSenha } from "../../src/senha.ts";

const SENHA = "senha-longa-do-ney-1";

interface Ambiente {
  deps: Dependencias;
  arquivo: { conteudo: string | null };
  publicados: string[];
  saidas: string[];
  erros: string[];
  senhasPedidas: string[];
}

function montar(senhas: string[], publicar?: (json: string) => { ok: boolean; detalhe: string }): Ambiente {
  const arquivo: { conteudo: string | null } = { conteudo: null };
  const publicados: string[] = [];
  const saidas: string[] = [];
  const erros: string[] = [];
  const senhasPedidas: string[] = [];
  const fila = [...senhas];
  const deps: Dependencias = {
    lerSenha: (rotulo) => {
      senhasPedidas.push(rotulo);
      return Promise.resolve(fila.shift() ?? "");
    },
    publicar:
      publicar ??
      ((json) => {
        publicados.push(json);
        return { ok: true, detalhe: "" };
      }),
    lerArquivo: () => arquivo.conteudo,
    gravarArquivo: (conteudo) => {
      arquivo.conteudo = conteudo;
    },
    saida: (texto) => saidas.push(texto),
    erro: (texto) => erros.push(texto),
  };
  return { deps, arquivo, publicados, saidas, erros, senhasPedidas };
}

describe("CLI de usuarios", () => {
  it("gera hash que o Worker consegue verificar e publica a lista por stdin", async () => {
    const a = montar([SENHA, SENHA]);
    expect(await executar(["definir", "Ney", "--admin"], a.deps)).toBe(0);
    expect(a.senhasPedidas).toHaveLength(2);
    expect(a.publicados).toHaveLength(1);
    expect(a.arquivo.conteudo).not.toBeNull();
    const usuarios = carregarUsuarios(a.publicados[0]);
    const ney = usuarios.get("ney");
    expect(ney?.admin).toBe(true);
    expect(ney).toBeDefined();
    expect(await verificarSenha(SENHA, ney!)).toBe(true);
    expect(await verificarSenha("outra-senha-qualquer", ney!)).toBe(false);
  });

  it("grava no arquivo so usuario, hash, sal, iteracoes e admin, sem a senha", async () => {
    const a = montar([SENHA, SENHA]);
    await executar(["definir", "ney"], a.deps);
    const lista = JSON.parse(a.arquivo.conteudo ?? "[]") as Record<string, unknown>[];
    expect(lista).toHaveLength(1);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual(["admin", "hash", "iteracoes", "sal", "usuario"]);
    expect(a.arquivo.conteudo).not.toContain(SENHA);
    expect(a.publicados.join("")).not.toContain(SENHA);
    expect([...a.saidas, ...a.erros, ...a.senhasPedidas].join("\n")).not.toContain(SENHA);
  });

  it("recusa senha com menos de 12 caracteres sem publicar nem gravar", async () => {
    const curta = "a".repeat(MINIMO_SENHA_CADASTRO - 1);
    const a = montar([curta, curta]);
    expect(await executar(["definir", "ney"], a.deps)).toBe(1);
    expect(a.publicados).toHaveLength(0);
    expect(a.arquivo.conteudo).toBeNull();
    expect(a.erros.join("")).toContain("12");
    expect(a.erros.join("")).not.toContain(curta);
  });

  it("recusa senha acima de 256 caracteres e confirmacao diferente", async () => {
    const longa = "a".repeat(257);
    const a = montar([longa, longa]);
    expect(await executar(["definir", "ney"], a.deps)).toBe(1);
    const b = montar([SENHA, `${SENHA}x`]);
    expect(await executar(["definir", "ney"], b.deps)).toBe(1);
    expect(b.publicados).toHaveLength(0);
  });

  it("nao aceita senha como argumento", async () => {
    const a = montar([SENHA, SENHA]);
    expect(await executar(["definir", "ney", SENHA], a.deps)).toBe(2);
    expect(await executar(["definir", "ney", "--senha=abc"], a.deps)).toBe(2);
    expect(a.senhasPedidas).toHaveLength(0);
    expect(a.publicados).toHaveLength(0);
  });

  it("troca a senha, mantem o admin e normaliza o nome", async () => {
    const a = montar([SENHA, SENHA, `${SENHA}-nova`, `${SENHA}-nova`]);
    await executar(["definir", "ney", "--admin"], a.deps);
    await executar(["definir", " NEY "], a.deps);
    const usuarios = carregarUsuarios(a.publicados[1]);
    expect(usuarios.size).toBe(1);
    expect(usuarios.get("ney")?.admin).toBe(true);
    expect(await verificarSenha(`${SENHA}-nova`, usuarios.get("ney")!)).toBe(true);
    expect(await verificarSenha(SENHA, usuarios.get("ney")!)).toBe(false);
  });

  it("rebaixa admin com --sem-admin e acrescenta outros usuarios", async () => {
    const a = montar([SENHA, SENHA, SENHA, SENHA, SENHA, SENHA]);
    await executar(["definir", "ney", "--admin"], a.deps);
    await executar(["definir", "ana"], a.deps);
    await executar(["definir", "ney", "--sem-admin"], a.deps);
    const usuarios = carregarUsuarios(a.publicados[2]);
    expect([...usuarios.keys()].sort()).toEqual(["ana", "ney"]);
    expect(usuarios.get("ney")?.admin).toBe(false);
    expect(usuarios.get("ana")?.admin).toBe(false);
  });

  it("remove usuario e publica a lista nova", async () => {
    const a = montar([SENHA, SENHA, SENHA, SENHA]);
    await executar(["definir", "ney"], a.deps);
    await executar(["definir", "ana"], a.deps);
    expect(await executar(["remover", "ANA"], a.deps)).toBe(0);
    expect([...carregarUsuarios(a.publicados[2]).keys()]).toEqual(["ney"]);
    expect(await executar(["remover", "ana"], a.deps)).toBe(1);
    expect(await executar(["remover", "ney"], a.deps)).toBe(0);
    expect(a.publicados[3]).toBe("[]");
  });

  it("nao grava o arquivo nem imprime o JSON quando o wrangler falha", async () => {
    let enviado = "";
    const a = montar([SENHA, SENHA], (json) => {
      enviado = json;
      return { ok: false, detalhe: "Código 1." };
    });
    expect(await executar(["definir", "ney"], a.deps)).toBe(1);
    expect(a.arquivo.conteudo).toBeNull();
    expect(enviado).not.toBe("");
    const impresso = [...a.saidas, ...a.erros].join("\n");
    expect(impresso).not.toContain(enviado);
    expect(impresso).not.toContain(SENHA);
    expect(impresso).toContain("Falha ao publicar");
  });

  it("mostra o uso para comando desconhecido ou sem nome", async () => {
    const a = montar([]);
    expect(await executar([], a.deps)).toBe(2);
    expect(await executar(["apagar", "ney"], a.deps)).toBe(2);
    expect(await executar(["definir"], a.deps)).toBe(2);
    expect(await executar(["remover"], a.deps)).toBe(2);
    expect(await executar(["definir", "u".repeat(65)], a.deps)).toBe(2);
  });
});
