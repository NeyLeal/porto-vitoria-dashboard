import { BYTES_HASH, BYTES_SAL, ITERACOES_PBKDF2, MINIMO_ITERACOES_PBKDF2 } from "./constantes.ts";
import { textoParaBytes } from "./codificacao.ts";

export interface Credencial {
  hash: Uint8Array<ArrayBuffer>;
  sal: Uint8Array<ArrayBuffer>;
  iteracoes: number;
}

const SAL_FALSO = new Uint8Array(BYTES_SAL);
const HASH_FALSO = new Uint8Array(BYTES_HASH);

export async function derivarHash(
  senha: string,
  sal: Uint8Array<ArrayBuffer>,
  iteracoes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const chave = await crypto.subtle.importKey("raw", textoParaBytes(senha), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteracoes },
    chave,
    BYTES_HASH * 8,
  );
  return new Uint8Array(bits);
}

export function iguaisEmTempoConstante(a: Uint8Array, b: Uint8Array): boolean {
  const tamanho = Math.max(a.length, b.length);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < tamanho; i += 1) {
    diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diferenca === 0;
}

export async function criarCredencial(
  senha: string,
  iteracoes: number = ITERACOES_PBKDF2,
): Promise<Credencial> {
  if (!Number.isInteger(iteracoes) || iteracoes < MINIMO_ITERACOES_PBKDF2) {
    throw new RangeError("iteracoes abaixo do minimo");
  }
  const sal = crypto.getRandomValues(new Uint8Array(BYTES_SAL));
  const hash = await derivarHash(senha, sal, iteracoes);
  return { hash, sal, iteracoes };
}

export async function verificarSenha(senha: string, credencial: Credencial): Promise<boolean> {
  const calculado = await derivarHash(senha, credencial.sal, credencial.iteracoes);
  return iguaisEmTempoConstante(calculado, credencial.hash);
}

export async function gastarHashSemUsuario(senha: string): Promise<false> {
  await verificarSenha(senha, { hash: HASH_FALSO, sal: SAL_FALSO, iteracoes: ITERACOES_PBKDF2 });
  return false;
}
