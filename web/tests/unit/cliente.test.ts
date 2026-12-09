import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarJson, urlArquivo } from '../../src/dados/cliente';
import { carregarAgora, carregarHistorico } from '../../src/dados/carregar';
import { ErroDados } from '../../src/dados/erros';
import { AGORA_MS, BASE_TESTE, criarIndice, fetchPorRotas, rotasCompletas, urlDaEntrada } from '../fixtures/dados';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function erroDe(promessa: Promise<unknown>): Promise<ErroDados> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroDados);
    return erro as ErroDados;
  }
  throw new Error('Era esperado um erro.');
}

describe('buscarJson', () => {
  it('chama fetch sem credenciais, sem referrer e sem cache', async () => {
    const simulado = vi.fn(() => Promise.resolve(new Response('{"a":1}')));
    vi.stubGlobal('fetch', simulado);
    const sinal = new AbortController().signal;
    expect(await buscarJson('https://exemplo.com/a.json', sinal)).toEqual({ a: 1 });
    expect(simulado).toHaveBeenCalledWith('https://exemplo.com/a.json', {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: sinal,
    });
  });

  it.each([404, 500])('informa erro HTTP %i', async (status) => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('x', { status })));
    const erro = await erroDe(buscarJson('https://exemplo.com/a.json', new AbortController().signal));
    expect(erro.tipo).toBe('http');
    expect(erro.message).toContain(String(status));
  });

  it('informa falha de rede', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('falhou')));
    expect((await erroDe(buscarJson('https://exemplo.com/a.json', new AbortController().signal))).tipo).toBe('rede');
  });

  it('repassa o aborto sem transformar em erro de rede', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new DOMException('abortado', 'AbortError')));
    await expect(buscarJson('https://exemplo.com/a.json', new AbortController().signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('informa JSON malformado', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{quebrado')));
    expect((await erroDe(buscarJson('https://exemplo.com/a.json', new AbortController().signal))).tipo).toBe('json');
  });

  it('rejeita resposta acima de 10 MB pelo cabeçalho e pelo texto lido', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('{}', { headers: { 'content-length': String(11 * 1024 * 1024) } })),
    );
    expect((await erroDe(buscarJson('https://exemplo.com/a.json', new AbortController().signal))).tipo).toBe('tamanho');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(`"${'a'.repeat(11 * 1024 * 1024)}"`)));
    expect((await erroDe(buscarJson('https://exemplo.com/a.json', new AbortController().signal))).tipo).toBe('tamanho');
  });
});

describe('urlArquivo', () => {
  it('monta a URL dentro da base', () => {
    expect(urlArquivo(BASE_TESTE, 'visitas/2026-12.json')).toBe(`${BASE_TESTE}visitas/2026-12.json`);
  });

  it.each(['../agora.json', '../../x.json', 'https://evil.example/x.json', '//evil.example/x.json', '/outro/x.json'])(
    'rejeita %s',
    (caminho) => {
      expect(() => urlArquivo(BASE_TESTE, caminho)).toThrow(ErroDados);
    },
  );
});

describe('carregarAgora', () => {
  it('carrega agora e coleta', async () => {
    vi.stubGlobal('fetch', fetchPorRotas(rotasCompletas()));
    const carga = await carregarAgora(BASE_TESTE, new AbortController().signal);
    expect(carga.agora.navios).toHaveLength(7);
    expect(carga.coleta?.ultima_coleta).toBe('2026-12-09T13:30:00-03:00');
  });

  it('segue sem a coleta quando coleta.json falha', async () => {
    const rotas = rotasCompletas();
    delete rotas['coleta.json'];
    vi.stubGlobal('fetch', fetchPorRotas(rotas));
    const carga = await carregarAgora(BASE_TESTE, new AbortController().signal);
    expect(carga.coleta).toBeNull();
  });

  it('falha quando agora.json falha', async () => {
    const rotas = rotasCompletas();
    delete rotas['agora.json'];
    vi.stubGlobal('fetch', fetchPorRotas(rotas));
    expect((await erroDe(carregarAgora(BASE_TESTE, new AbortController().signal))).tipo).toBe('http');
  });
});

describe('carregarHistorico', () => {
  it('busca só os arquivos válidos do índice', async () => {
    const rotas = rotasCompletas();
    rotas['indice.json'] = {
      versao: 1,
      visitas: ['2026-12', '../agora', 'https://evil.example/x', '2026-13', '__proto__'],
      bercos: ['2026-12', '2026-12/../../x'],
      diario: [2026, 2026.5, -1],
    };
    const simulado = vi.fn(fetchPorRotas(rotas));
    vi.stubGlobal('fetch', simulado);
    const carga = await carregarHistorico(BASE_TESTE, 'todo', AGORA_MS, new AbortController().signal);
    const urls = simulado.mock.calls.map(([entrada]) => urlDaEntrada(entrada)).sort();
    expect(urls).toEqual(
      [
        `${BASE_TESTE}diario/2026.json`,
        `${BASE_TESTE}indice.json`,
        `${BASE_TESTE}visitas/2026-12.json`,
      ].sort(),
    );
    expect(carga.visitas).toHaveLength(3);
    expect(carga.dias).toHaveLength(3);
  });

  it('não busca os arquivos de berços do índice', async () => {
    const simulado = vi.fn(fetchPorRotas(rotasCompletas()));
    vi.stubGlobal('fetch', simulado);
    await carregarHistorico(BASE_TESTE, 'todo', AGORA_MS, new AbortController().signal);
    const urls = simulado.mock.calls.map(([entrada]) => urlDaEntrada(entrada));
    expect(urls.some((url) => url.includes('bercos/'))).toBe(false);
  });

  it('devolve listas vazias quando o índice está vazio', async () => {
    const rotas = rotasCompletas();
    rotas['indice.json'] = { versao: 1, visitas: [], bercos: [], diario: [] };
    vi.stubGlobal('fetch', fetchPorRotas(rotas));
    const carga = await carregarHistorico(BASE_TESTE, '30', AGORA_MS, new AbortController().signal);
    expect(carga.visitas).toEqual([]);
    expect(carga.dias).toEqual([]);
  });

  it('busca no máximo 36 arquivos mensais de visitas', async () => {
    const meses = Array.from({ length: 60 }, (_, i) => `${String(2020 + Math.floor(i / 12))}-${String((i % 12) + 1).padStart(2, '0')}`);
    const rotas: Record<string, unknown> = { 'indice.json': { ...criarIndice(), visitas: meses, bercos: meses, diario: [] } };
    const simulado = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ versao: 1, visitas: [], horas: [] }))),
    );
    vi.stubGlobal('fetch', (entrada: RequestInfo | URL) =>
      urlDaEntrada(entrada).endsWith('indice.json') ? Promise.resolve(new Response(JSON.stringify(rotas['indice.json']))) : simulado(),
    );
    await carregarHistorico(BASE_TESTE, 'todo', AGORA_MS, new AbortController().signal);
    expect(simulado).toHaveBeenCalledTimes(36);
  });

  it('só busca os meses do período', async () => {
    const rotas = rotasCompletas();
    rotas['indice.json'] = { versao: 1, visitas: ['2026-06', '2026-11', '2026-12'], bercos: [], diario: [] };
    rotas['visitas/2026-11.json'] = { versao: 1, visitas: [] };
    const simulado = vi.fn(fetchPorRotas(rotas));
    vi.stubGlobal('fetch', simulado);
    await carregarHistorico(BASE_TESTE, '30', AGORA_MS, new AbortController().signal);
    const urls = simulado.mock.calls.map(([entrada]) => urlDaEntrada(entrada));
    expect(urls.some((url) => url.endsWith('visitas/2026-06.json'))).toBe(false);
    expect(urls.some((url) => url.endsWith('visitas/2026-11.json'))).toBe(true);
  });
});
