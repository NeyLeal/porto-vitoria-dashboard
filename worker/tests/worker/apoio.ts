import { env } from "cloudflare:workers";
import type { Ambiente } from "../../src/ambiente.ts";
import { paraBase64 } from "../../src/codificacao.ts";
import worker from "../../src/index.ts";
import { criarCredencial } from "../../src/senha.ts";
import { criarSessao, importarChave } from "../../src/sessao.ts";
import { lerUsuariosArmazenados } from "../../src/usuarios.ts";
import type { UsuarioArmazenado } from "../../src/usuarios.ts";

export const ORIGEM = "https://porto.painelportovix.workers.dev";
export const CHAVE = "chave-de-teste-com-mais-de-trinta-e-dois-bytes";
export const SENHA_NEY = "senha-do-ney-12345";
export const SENHA_ANA = "senha-da-ana-67890";

export interface Cenario {
  usuarios: string;
  ambiente: Ambiente;
}

async function armazenado(usuario: string, senha: string, admin: boolean): Promise<UsuarioArmazenado> {
  const credencial = await criarCredencial(senha);
  return {
    usuario,
    hash: paraBase64(credencial.hash),
    sal: paraBase64(credencial.sal),
    iteracoes: credencial.iteracoes,
    admin,
  };
}

export async function montarUsuarios(): Promise<UsuarioArmazenado[]> {
  return [await armazenado("ney", SENHA_NEY, true), await armazenado("ana", SENHA_ANA, false)];
}

export function montarAmbiente(usuarios: UsuarioArmazenado[], sobrescritas?: Partial<Ambiente>): Ambiente {
  return {
    ...env,
    SESSAO_CHAVE: CHAVE,
    USUARIOS: JSON.stringify(usuarios),
    ...sobrescritas,
  };
}

export function pedido(
  caminho: string,
  opcoes: { metodo?: string; corpo?: unknown; cabecalhos?: Record<string, string>; origem?: string | null } = {},
): Request {
  const metodo = opcoes.metodo ?? (opcoes.corpo === undefined ? "GET" : "POST");
  const cabecalhos = new Headers(opcoes.cabecalhos);
  if (metodo !== "GET" && opcoes.origem !== null && !cabecalhos.has("Origin")) {
    cabecalhos.set("Origin", opcoes.origem ?? ORIGEM);
  }
  if (opcoes.origem === null) {
    cabecalhos.delete("Origin");
  }
  const corpo =
    opcoes.corpo === undefined
      ? undefined
      : typeof opcoes.corpo === "string"
        ? opcoes.corpo
        : JSON.stringify(opcoes.corpo);
  return new Request(`${ORIGEM}${caminho}`, { method: metodo, headers: cabecalhos, body: corpo });
}

export function chamar(ambiente: Ambiente, requisicao: Request): Promise<Response> {
  return worker.fetch(requisicao, ambiente);
}

export function login(
  ambiente: Ambiente,
  usuario: string,
  senha: string,
  cabecalhos?: Record<string, string>,
): Promise<Response> {
  return chamar(ambiente, pedido("/api/login", { corpo: { usuario, senha }, cabecalhos }));
}

export function cookieDe(resposta: Response): string {
  const bruto = resposta.headers.get("Set-Cookie") ?? "";
  return bruto.split(";")[0] ?? "";
}

export async function entrar(ambiente: Ambiente, usuario: string, senha: string): Promise<string> {
  const resposta = await login(ambiente, usuario, senha);
  if (resposta.status !== 204) {
    throw new Error(`login falhou com ${String(resposta.status)}`);
  }
  return cookieDe(resposta);
}

export async function cookieAssinado(usuario: string, agoraMs: number): Promise<string> {
  const chave = await importarChave(CHAVE);
  if (chave === null) {
    throw new Error("chave");
  }
  const { valorCookie } = await criarSessao(chave, usuario, agoraMs);
  return `sessao=${valorCookie}`;
}

export function comCookie(cookie: string, cabecalhos?: Record<string, string>): Record<string, string> {
  return { Cookie: cookie, ...cabecalhos };
}

export function usuariosDe(ambiente: Ambiente): UsuarioArmazenado[] {
  return lerUsuariosArmazenados(ambiente.USUARIOS);
}
