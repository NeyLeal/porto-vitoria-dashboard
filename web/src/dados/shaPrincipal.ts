import { ORIGEM_API_GITHUB, ORIGEM_RAW_GITHUB } from '../config/dadosUrl';
import { ehAborto } from './erros';

export const TEMPO_LIMITE_API_MS = 4000;
export const INTERVALO_MINIMO_API_MS = 30 * 1000;

const PADRAO_SHA = /^[0-9a-f]{40}$/;
const PADRAO_CAMINHO_BASE = /^\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})\/[A-Za-z0-9_.-]{1,100}\/dados\/$/;
const SOMENTE_PONTOS = /^\.+$/;
const TAMANHO_MAXIMO_RESPOSTA = 200;

export interface Repositorio {
  dono: string;
  repo: string;
}

export function repositorioDaBase(base: string): Repositorio | null {
  let analisada: URL;
  try {
    analisada = new URL(base);
  } catch {
    return null;
  }
  if (analisada.origin !== ORIGEM_RAW_GITHUB) {
    return null;
  }
  const encontrado = PADRAO_CAMINHO_BASE.exec(analisada.pathname);
  const dono = encontrado?.[1];
  const repo = encontrado?.[2];
  if (dono === undefined || repo === undefined || SOMENTE_PONTOS.test(dono) || SOMENTE_PONTOS.test(repo)) {
    return null;
  }
  return { dono, repo };
}

export function shaValido(texto: string): boolean {
  return PADRAO_SHA.test(texto);
}

export function baseDoCommit(repositorio: Repositorio, sha: string): string {
  if (!shaValido(sha)) {
    throw new Error('Identificador de commit inválido.');
  }
  return `${ORIGEM_RAW_GITHUB}/${repositorio.dono}/${repositorio.repo}/${sha}/dados/`;
}

function foiCancelado(sinal: AbortSignal): boolean {
  return sinal.aborted;
}

export async function buscarShaPrincipal(repositorio: Repositorio, sinal: AbortSignal): Promise<string | null> {
  if (sinal.aborted) {
    throw new DOMException('Busca cancelada.', 'AbortError');
  }
  const controlador = new AbortController();
  const abortar = (): void => {
    controlador.abort();
  };
  sinal.addEventListener('abort', abortar);
  const temporizador = setTimeout(abortar, TEMPO_LIMITE_API_MS);
  try {
    const resposta = await fetch(
      `${ORIGEM_API_GITHUB}/repos/${repositorio.dono}/${repositorio.repo}/commits/main`,
      {
        headers: { Accept: 'application/vnd.github.sha' },
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controlador.signal,
      },
    );
    if (!resposta.ok) {
      return null;
    }
    const texto = await resposta.text();
    return texto.length <= TAMANHO_MAXIMO_RESPOSTA && shaValido(texto) ? texto : null;
  } catch (erro) {
    if (ehAborto(erro) && foiCancelado(sinal)) {
      throw erro;
    }
    return null;
  } finally {
    clearTimeout(temporizador);
    sinal.removeEventListener('abort', abortar);
  }
}
