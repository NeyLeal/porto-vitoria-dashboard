import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  baseDoCommit,
  buscarShaPrincipal,
  repositorioDaBase,
  shaValido,
  TEMPO_LIMITE_API_MS,
} from '../../src/dados/shaPrincipal';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const REPOSITORIO = { dono: 'NeyLeal', repo: 'porto-vitoria-dashboard' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('repositorioDaBase', () => {
  it('extrai dono e repo da URL do raw.githubusercontent.com', () => {
    expect(repositorioDaBase('https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/main/dados/')).toEqual(
      REPOSITORIO,
    );
  });

  it.each([
    '/dados/',
    'https://dados.exemplo.com/NeyLeal/porto-vitoria-dashboard/main/dados/',
    'https://api.github.com/NeyLeal/porto-vitoria-dashboard/main/dados/',
    'https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/main/outra/',
    'https://raw.githubusercontent.com/NeyLeal/dados/',
    'https://raw.githubusercontent.com/NeyLeal/porto/main/dados/extra/',
    'https://raw.githubusercontent.com/%2e%2e/porto/main/dados/',
    'https://raw.githubusercontent.com/Ney%2FLeal/porto/main/dados/',
    'nao-e-url',
  ])('devolve null para %s', (base) => {
    expect(repositorioDaBase(base)).toBeNull();
  });
});

describe('shaValido e baseDoCommit', () => {
  it('aceita só 40 caracteres hexadecimais minúsculos', () => {
    expect(shaValido(SHA)).toBe(true);
    expect(shaValido(SHA.toUpperCase())).toBe(false);
    expect(shaValido(SHA.slice(1))).toBe(false);
    expect(shaValido(`${SHA}0`)).toBe(false);
    expect(shaValido(`${SHA}\n`)).toBe(false);
    expect(shaValido(`${SHA.slice(2)}g0`)).toBe(false);
    expect(shaValido(`${SHA.slice(3)}/..`)).toBe(false);
    expect(shaValido('')).toBe(false);
  });

  it('monta a base do commit só com sha válido', () => {
    expect(baseDoCommit(REPOSITORIO, SHA)).toBe(
      `https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/${SHA}/dados/`,
    );
    expect(() => baseDoCommit(REPOSITORIO, '../..')).toThrow();
    expect(() => baseDoCommit(REPOSITORIO, `${SHA.slice(3)}a/b`)).toThrow();
  });
});

describe('buscarShaPrincipal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('devolve o sha quando a resposta é válida', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(SHA, { status: 200 })));
    expect(await buscarShaPrincipal(REPOSITORIO, new AbortController().signal)).toBe(SHA);
  });

  it.each([403, 429, 500])('devolve null com HTTP %i', async (status) => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('x', { status })));
    expect(await buscarShaPrincipal(REPOSITORIO, new AbortController().signal)).toBeNull();
  });

  it('devolve null com falha de rede', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('rede')));
    expect(await buscarShaPrincipal(REPOSITORIO, new AbortController().signal)).toBeNull();
  });

  it('devolve null quando a resposta é grande demais ou não é um sha', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('a'.repeat(5000), { status: 200 })));
    expect(await buscarShaPrincipal(REPOSITORIO, new AbortController().signal)).toBeNull();
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{"sha":"x"}', { status: 200 })));
    expect(await buscarShaPrincipal(REPOSITORIO, new AbortController().signal)).toBeNull();
  });

  it('desiste depois do tempo limite curto', async () => {
    vi.stubGlobal(
      'fetch',
      (_entrada: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolver, rejeitar) => {
          init?.signal?.addEventListener('abort', () => {
            rejeitar(new DOMException('abortado', 'AbortError'));
          });
        }),
    );
    const pendente = buscarShaPrincipal(REPOSITORIO, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(TEMPO_LIMITE_API_MS + 1);
    expect(await pendente).toBeNull();
    expect(TEMPO_LIMITE_API_MS).toBeLessThanOrEqual(5000);
  });

  it('propaga o cancelamento de quem chamou', async () => {
    vi.stubGlobal(
      'fetch',
      (_entrada: RequestInfo | URL, init?: RequestInit) =>
        new Promise((_resolver, rejeitar) => {
          init?.signal?.addEventListener('abort', () => {
            rejeitar(new DOMException('abortado', 'AbortError'));
          });
        }),
    );
    const controlador = new AbortController();
    const pendente = buscarShaPrincipal(REPOSITORIO, controlador.signal);
    const resultado = expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
    controlador.abort();
    await resultado;
  });
});
