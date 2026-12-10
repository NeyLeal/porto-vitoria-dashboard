import { MINIMO_BYTES_CHAVE, NOME_COOKIE, SESSAO_SEGUNDOS } from "./constantes.ts";
import { deBase64Url, paraBase64Url, textoParaBytes } from "./codificacao.ts";

export interface Sessao {
  usuario: string;
  id: string;
  exp: number;
}

const PADRAO_ID = /^[A-Za-z0-9_-]{22}$/;
const PADRAO_COOKIE = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;
const BYTES_ASSINATURA = 32;

export async function importarChave(segredo: string | undefined): Promise<CryptoKey | null> {
  if (segredo === undefined) {
    return null;
  }
  const bytes = textoParaBytes(segredo);
  if (bytes.length < MINIMO_BYTES_CHAVE) {
    return null;
  }
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function criarSessao(
  chave: CryptoKey,
  usuario: string,
  agoraMs: number,
): Promise<{ sessao: Sessao; valorCookie: string }> {
  const id = paraBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  const exp = Math.floor(agoraMs / 1000) + SESSAO_SEGUNDOS;
  const carga = paraBase64Url(textoParaBytes(JSON.stringify({ u: usuario, i: id, e: exp })));
  const assinatura = await crypto.subtle.sign("HMAC", chave, textoParaBytes(carga));
  return {
    sessao: { usuario, id, exp },
    valorCookie: `${carga}.${paraBase64Url(new Uint8Array(assinatura))}`,
  };
}

export async function verificarCookie(
  chave: CryptoKey,
  valor: string,
  agoraMs: number,
): Promise<Sessao | null> {
  const partes = PADRAO_COOKIE.exec(valor);
  const carga = partes?.[1];
  const textoAssinatura = partes?.[2];
  if (carga === undefined || textoAssinatura === undefined) {
    return null;
  }
  const assinatura = deBase64Url(textoAssinatura);
  if (assinatura?.length !== BYTES_ASSINATURA) {
    return null;
  }
  const valida = await crypto.subtle.verify("HMAC", chave, assinatura, textoParaBytes(carga));
  if (!valida) {
    return null;
  }
  const bytes = deBase64Url(carga);
  if (bytes === null) {
    return null;
  }
  let conteudo: unknown;
  try {
    conteudo = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof conteudo !== "object" || conteudo === null) {
    return null;
  }
  const { u, i, e } = conteudo as Record<string, unknown>;
  if (typeof u !== "string" || typeof i !== "string" || !PADRAO_ID.test(i)) {
    return null;
  }
  if (typeof e !== "number" || !Number.isInteger(e)) {
    return null;
  }
  const exp = e * 1000;
  if (exp <= agoraMs || exp > agoraMs + SESSAO_SEGUNDOS * 1000) {
    return null;
  }
  return { usuario: u, id: i, exp: e };
}

export function lerCookieSessao(cabecalho: string | null): string | null {
  if (cabecalho === null) {
    return null;
  }
  const valores = cabecalho
    .split(";")
    .map((parte) => parte.trim())
    .filter((parte) => parte.startsWith(`${NOME_COOKIE}=`))
    .map((parte) => parte.slice(NOME_COOKIE.length + 1));
  return valores.length === 1 ? (valores[0] ?? null) : null;
}

const ATRIBUTOS = "Path=/; HttpOnly; Secure; SameSite=Strict";

export function cookieDeSessao(valor: string): string {
  return `${NOME_COOKIE}=${valor}; Max-Age=${String(SESSAO_SEGUNDOS)}; ${ATRIBUTOS}`;
}

export function cookieApagado(): string {
  return `${NOME_COOKIE}=; Max-Age=0; ${ATRIBUTOS}`;
}
