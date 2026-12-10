import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAXIMO_SENHA, MAXIMO_USUARIO, MINIMO_SENHA_CADASTRO } from "../src/constantes.ts";
import { contarCaracteres, normalizarUsuario } from "../src/normalizar.ts";
import { criarCredencial } from "../src/senha.ts";
import { lerUsuariosArmazenados, paraArmazenado } from "../src/usuarios.ts";
import type { UsuarioArmazenado } from "../src/usuarios.ts";
import { lerSenhaOculta } from "./senha-terminal.ts";

export interface ResultadoPublicacao {
  ok: boolean;
  detalhe: string;
}

export interface Dependencias {
  lerSenha: (rotulo: string) => Promise<string>;
  publicar: (json: string) => ResultadoPublicacao;
  lerArquivo: () => string | null;
  gravarArquivo: (conteudo: string) => void;
  saida: (texto: string) => void;
  erro: (texto: string) => void;
}

const USO =
  "Uso: npm run usuario -- definir <nome> [--admin | --sem-admin]\n     npm run usuario -- remover <nome>";

function serializar(lista: UsuarioArmazenado[]): string {
  const limpa = lista.map(({ usuario, hash, sal, iteracoes, admin }) => ({
    usuario,
    hash,
    sal,
    iteracoes,
    admin,
  }));
  return `${JSON.stringify(limpa, null, 2)}\n`;
}

function validarNome(bruto: string | undefined): string | null {
  if (bruto === undefined) {
    return null;
  }
  const nome = normalizarUsuario(bruto);
  const tamanho = contarCaracteres(nome);
  return tamanho >= 1 && tamanho <= MAXIMO_USUARIO ? nome : null;
}

async function definir(argumentos: string[], deps: Dependencias): Promise<number> {
  const [bruto, ...opcoes] = argumentos;
  const nome = validarNome(bruto);
  const invalidas = opcoes.filter((opcao) => opcao !== "--admin" && opcao !== "--sem-admin");
  if (nome === null || invalidas.length > 0 || opcoes.length > 1) {
    deps.erro(USO);
    return 2;
  }
  const arquivo = deps.lerArquivo();
  const lista = arquivo === null ? [] : lerUsuariosArmazenados(arquivo);
  const existente = lista.find((item) => item.usuario === nome);
  const admin = opcoes.includes("--admin")
    ? true
    : opcoes.includes("--sem-admin")
      ? false
      : (existente?.admin ?? false);
  const senha = await deps.lerSenha("Senha: ");
  const confirmacao = await deps.lerSenha("Repita a senha: ");
  if (senha !== confirmacao) {
    deps.erro("As senhas não conferem.");
    return 1;
  }
  const tamanho = contarCaracteres(senha);
  if (tamanho < MINIMO_SENHA_CADASTRO || tamanho > MAXIMO_SENHA) {
    deps.erro(
      `A senha precisa ter de ${String(MINIMO_SENHA_CADASTRO)} a ${String(MAXIMO_SENHA)} caracteres.`,
    );
    return 1;
  }
  const novo = paraArmazenado(nome, await criarCredencial(senha), admin);
  const nova = [...lista.filter((item) => item.usuario !== nome), novo];
  return publicarEGravar(nova, deps, `Usuário ${nome} definido.`);
}

function remover(argumentos: string[], deps: Dependencias): number {
  const nome = validarNome(argumentos[0]);
  if (nome === null || argumentos.length !== 1) {
    deps.erro(USO);
    return 2;
  }
  const arquivo = deps.lerArquivo();
  const lista = arquivo === null ? [] : lerUsuariosArmazenados(arquivo);
  if (!lista.some((item) => item.usuario === nome)) {
    deps.erro("Usuário não encontrado.");
    return 1;
  }
  return publicarEGravar(
    lista.filter((item) => item.usuario !== nome),
    deps,
    `Usuário ${nome} removido.`,
  );
}

function publicarEGravar(lista: UsuarioArmazenado[], deps: Dependencias, sucesso: string): number {
  const conteudo = serializar(lista);
  const json = JSON.stringify(JSON.parse(conteudo));
  const resultado = deps.publicar(json);
  if (!resultado.ok) {
    deps.erro(`Falha ao publicar o secret USUARIOS. ${resultado.detalhe}`.trim());
    return 1;
  }
  deps.gravarArquivo(conteudo);
  deps.saida(sucesso);
  return 0;
}

export async function executar(argumentos: string[], deps: Dependencias): Promise<number> {
  const [comando, ...resto] = argumentos;
  try {
    if (comando === "definir") {
      return await definir(resto, deps);
    }
    if (comando === "remover") {
      return remover(resto, deps);
    }
  } catch (causa) {
    deps.erro(causa instanceof Error && causa.message !== "" ? causa.message : "Erro inesperado.");
    return 1;
  }
  deps.erro(USO);
  return 2;
}

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARQUIVO_USUARIOS = join(RAIZ, ".usuarios.json");

function publicarComWrangler(json: string): ResultadoPublicacao {
  const wrangler = join(RAIZ, "node_modules", "wrangler", "bin", "wrangler.js");
  const resposta = spawnSync(process.execPath, [wrangler, "secret", "put", "USUARIOS"], {
    cwd: RAIZ,
    input: json,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (resposta.status === 0) {
    return { ok: true, detalhe: "" };
  }
  const detalhe = `Código ${String(resposta.status)}. ${resposta.stderr}`.split(json).join("[removido]");
  return { ok: false, detalhe: detalhe.slice(0, 2000) };
}

const dependenciasReais: Dependencias = {
  lerSenha: lerSenhaOculta,
  publicar: publicarComWrangler,
  lerArquivo: () => (existsSync(ARQUIVO_USUARIOS) ? readFileSync(ARQUIVO_USUARIOS, "utf8") : null),
  gravarArquivo: (conteudo) => {
    writeFileSync(ARQUIVO_USUARIOS, conteudo, { encoding: "utf8", mode: 0o600 });
  },
  saida: (texto) => {
    process.stdout.write(`${texto}\n`);
  },
  erro: (texto) => {
    process.stderr.write(`${texto}\n`);
  },
};

const entrada = process.argv[1];
if (entrada !== undefined && import.meta.url === pathToFileURL(entrada).href) {
  process.exitCode = await executar(process.argv.slice(2), dependenciasReais);
}
