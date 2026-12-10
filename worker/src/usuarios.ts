import {
  BYTES_HASH,
  BYTES_SAL,
  MAXIMO_ITERACOES_PBKDF2,
  MAXIMO_USUARIO,
  MINIMO_ITERACOES_PBKDF2,
} from "./constantes.ts";
import { deBase64, paraBase64 } from "./codificacao.ts";
import { contarCaracteres, normalizarUsuario } from "./normalizar.ts";
import type { Credencial } from "./senha.ts";

export class ConfiguracaoInvalida extends Error {}

export interface UsuarioArmazenado {
  usuario: string;
  hash: string;
  sal: string;
  iteracoes: number;
  admin: boolean;
}

export interface UsuarioCarregado extends Credencial {
  usuario: string;
  admin: boolean;
}

const CHAVES = ["admin", "hash", "iteracoes", "sal", "usuario"];

function registroSimples(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function validarItem(item: unknown): UsuarioArmazenado {
  if (!registroSimples(item) || Object.keys(item).sort().join() !== CHAVES.join()) {
    throw new ConfiguracaoInvalida();
  }
  const { usuario, hash, sal, iteracoes, admin } = item;
  if (
    typeof usuario !== "string" ||
    typeof hash !== "string" ||
    typeof sal !== "string" ||
    typeof admin !== "boolean" ||
    typeof iteracoes !== "number" ||
    !Number.isInteger(iteracoes) ||
    iteracoes < MINIMO_ITERACOES_PBKDF2 ||
    iteracoes > MAXIMO_ITERACOES_PBKDF2
  ) {
    throw new ConfiguracaoInvalida();
  }
  const nome = normalizarUsuario(usuario);
  const tamanho = contarCaracteres(nome);
  if (nome !== usuario || tamanho < 1 || tamanho > MAXIMO_USUARIO) {
    throw new ConfiguracaoInvalida();
  }
  if (deBase64(hash)?.length !== BYTES_HASH || deBase64(sal)?.length !== BYTES_SAL) {
    throw new ConfiguracaoInvalida();
  }
  return { usuario, hash, sal, iteracoes, admin };
}

export function lerUsuariosArmazenados(bruto: string | undefined): UsuarioArmazenado[] {
  if (bruto === undefined) {
    throw new ConfiguracaoInvalida();
  }
  let analisado: unknown;
  try {
    analisado = JSON.parse(bruto);
  } catch {
    throw new ConfiguracaoInvalida();
  }
  if (!Array.isArray(analisado)) {
    throw new ConfiguracaoInvalida();
  }
  const itens = analisado.map(validarItem);
  if (new Set(itens.map((item) => item.usuario)).size !== itens.length) {
    throw new ConfiguracaoInvalida();
  }
  return itens;
}

export function carregarUsuarios(bruto: string | undefined): Map<string, UsuarioCarregado> {
  const mapa = new Map<string, UsuarioCarregado>();
  for (const item of lerUsuariosArmazenados(bruto)) {
    const hash = deBase64(item.hash);
    const sal = deBase64(item.sal);
    if (hash === null || sal === null) {
      throw new ConfiguracaoInvalida();
    }
    mapa.set(item.usuario, {
      usuario: item.usuario,
      admin: item.admin,
      hash,
      sal,
      iteracoes: item.iteracoes,
    });
  }
  return mapa;
}

export function paraArmazenado(
  usuario: string,
  credencial: Credencial,
  admin: boolean,
): UsuarioArmazenado {
  return {
    usuario,
    hash: paraBase64(credencial.hash),
    sal: paraBase64(credencial.sal),
    iteracoes: credencial.iteracoes,
    admin,
  };
}
