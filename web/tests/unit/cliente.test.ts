import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarClienteApi } from '../../src/dados/cliente';
import { ErroDados } from '../../src/dados/erros';
import { criarAcessos, criarAgora, criarSessao, erroApi, resposta, semCorpo } from '../fixtures/dados';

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

function sinal(): AbortSignal {
  return new AbortController().signal;
}

describe('cliente da API', () => {
  it('chama caminhos fixos com credenciais do mesmo site, sem referrer, sem cache e sem redirecionamento', async () => {
    const simulado = vi.fn(() => Promise.resolve(resposta(criarAgora())));
    vi.stubGlobal('fetch', simulado);
    await criarClienteApi(() => undefined).agora(sinal());
    expect(simulado).toHaveBeenCalledTimes(1);
    const [caminho, opcoes] = simulado.mock.calls[0] as unknown as [string, RequestInit];
    expect(caminho).toBe('/api/agora');
    expect(opcoes).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
    expect(opcoes.headers).toEqual({ Accept: 'application/json' });
    expect(opcoes).not.toHaveProperty('mode');
  });

  it('nunca envia cabeçalho de autorização nem token', async () => {
    const simulado = vi.fn<typeof fetch>(() => Promise.resolve(resposta(criarSessaoComum())));
    vi.stubGlobal('fetch', simulado);
    await criarClienteApi(() => undefined).sessao();
    const opcoes = simulado.mock.calls[0]?.[1];
    expect(JSON.stringify(opcoes?.headers).toLowerCase()).not.toContain('authorization');
    expect(JSON.stringify(opcoes).toLowerCase()).not.toContain('token');
  });

  it('envia o login como JSON apenas no corpo do POST', async () => {
    const simulado = vi.fn<typeof fetch>(() => Promise.resolve(semCorpo()));
    vi.stubGlobal('fetch', simulado);
    await criarClienteApi(() => undefined).login('operador.exemplo', 'senha-ficticia');
    const [caminho, opcoes] = simulado.mock.calls[0] as unknown as [string, RequestInit];
    expect(caminho).toBe('/api/login');
    expect(opcoes.method).toBe('POST');
    expect(opcoes.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' });
    expect(JSON.parse(opcoes.body as string)).toEqual({ usuario: 'operador.exemplo', senha: 'senha-ficticia' });
    expect(caminho).not.toContain('senha');
  });

  it('monta a consulta de acessos só com dias da lista fixa', async () => {
    const simulado = vi.fn<typeof fetch>(() => Promise.resolve(resposta({ acessos: criarAcessos() })));
    vi.stubGlobal('fetch', simulado);
    const cliente = criarClienteApi(() => undefined);
    await cliente.acessos(30, sinal());
    await cliente.acessos(999, sinal());
    await cliente.acessos(Number.NaN, sinal());
    expect(simulado.mock.calls.map((chamada) => chamada[0])).toEqual([
      '/api/acessos?dias=30',
      '/api/acessos?dias=7',
      '/api/acessos?dias=7',
    ]);
  });

  it('informa erro HTTP com status e mensagem curta da API', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(erroApi(429, 'muitas_tentativas', 'Muitas tentativas.')));
    const erro = await erroDe(criarClienteApi(() => undefined).login('a', 'b'));
    expect(erro).toMatchObject({ tipo: 'http', status: 429, mensagemApi: 'Muitas tentativas.', codigo: 'muitas_tentativas' });
  });

  it('guarda motivo, falhas seguidas e última execução do 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          resposta(
            {
              erro: 'sem_dados',
              mensagem: 'Ainda não há dados.',
              motivo: 'login_recusado',
              falhas_seguidas: 12,
              ultima_execucao: '2026-12-11T10:05:00-03:00',
            },
            503,
          ),
        ),
      ),
    );
    const erro = await erroDe(criarClienteApi(() => undefined).agora(sinal()));
    expect(erro).toMatchObject({
      status: 503,
      motivo: 'login_recusado',
      falhas_seguidas: 12,
      ultima_execucao: '2026-12-11T10:05:00-03:00',
    });
  });

  it('503 sem os campos novos deixa motivo, falhas e última execução nulos', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(erroApi(503, 'sem_dados', 'Ainda não há dados.'))));
    const erro = await erroDe(criarClienteApi(() => undefined).agora(sinal()));
    expect(erro).toMatchObject({ status: 503, motivo: null, falhas_seguidas: null, ultima_execucao: null });
  });

  it('503 com motivo fora da lista vira erro_interno e com tipos errados ignora os campos', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(resposta({ erro: 'sem_dados', mensagem: 'x', motivo: 'inventado' }, 503))),
    );
    expect((await erroDe(criarClienteApi(() => undefined).agora(sinal()))).motivo).toBe('erro_interno');
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          resposta({ erro: 'sem_dados', mensagem: 'x', motivo: 4, falhas_seguidas: -2, ultima_execucao: 'ontem' }, 503),
        ),
      ),
    );
    expect(await erroDe(criarClienteApi(() => undefined).agora(sinal()))).toMatchObject({
      motivo: null,
      falhas_seguidas: null,
      ultima_execucao: null,
    });
  });

  it('descarta mensagem da API que não é texto ou passa de 200 caracteres', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(resposta({ erro: 'x', mensagem: 'a'.repeat(201) }, 400)));
    expect((await erroDe(criarClienteApi(() => undefined).login('a', 'b'))).mensagemApi).toBeNull();
    vi.stubGlobal('fetch', () => Promise.resolve(resposta({ erro: 'x', mensagem: { html: '<b>' } }, 400)));
    expect((await erroDe(criarClienteApi(() => undefined).login('a', 'b'))).mensagemApi).toBeNull();
  });

  it('informa falha de rede', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('falhou')));
    expect((await erroDe(criarClienteApi(() => undefined).sessao())).tipo).toBe('rede');
  });

  it('repassa o aborto sem transformar em erro de rede', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new DOMException('abortado', 'AbortError')));
    await expect(criarClienteApi(() => undefined).agora(sinal())).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejeita resposta com tipo de conteúdo diferente de JSON', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })),
    );
    expect((await erroDe(criarClienteApi(() => undefined).agora(sinal()))).tipo).toBe('json');
  });

  it('informa JSON malformado', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('{quebrado', { headers: { 'content-type': 'application/json' } })),
    );
    expect((await erroDe(criarClienteApi(() => undefined).agora(sinal()))).tipo).toBe('json');
  });

  it('rejeita resposta acima do limite pelo cabeçalho e pelo texto lido', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': '2000000' } }),
      ),
    );
    expect((await erroDe(criarClienteApi(() => undefined).acessos(7, sinal()))).tipo).toBe('tamanho');
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response(`"${'a'.repeat(1_100_000)}"`, { headers: { 'content-type': 'application/json' } })),
    );
    expect((await erroDe(criarClienteApi(() => undefined).acessos(7, sinal()))).tipo).toBe('tamanho');
  });

  it('rejeita corpo de agora acima de 10 MB', async () => {
    const corpo = `"${'a'.repeat(11_000_000)}"`;
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response(corpo, { headers: { 'content-type': 'application/json' } })),
    );
    expect((await erroDe(criarClienteApi(() => undefined).agora(sinal()))).tipo).toBe('tamanho');
  });

  it('trata 401 de vários pedidos paralelos como uma única transição', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(erroApi(401, 'nao_autenticado', 'Sessão inválida.')));
    const aoSemSessao = vi.fn();
    const cliente = criarClienteApi(aoSemSessao);
    const resultados = await Promise.allSettled([
      cliente.agora(sinal()),
      cliente.agora(sinal()),
      cliente.acessos(7, sinal()),
    ]);
    expect(aoSemSessao).toHaveBeenCalledTimes(1);
    for (const resultado of resultados) {
      expect(resultado).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } });
    }
  });

  it('bloqueia novos pedidos depois do encerramento e libera com retomar', async () => {
    const simulado = vi.fn(() => Promise.resolve(resposta(criarAgora())));
    vi.stubGlobal('fetch', simulado);
    const cliente = criarClienteApi(() => undefined);
    cliente.encerrar();
    await expect(cliente.agora(sinal())).rejects.toMatchObject({ name: 'AbortError' });
    expect(simulado).not.toHaveBeenCalled();
    cliente.retomar();
    await cliente.agora(sinal());
    expect(simulado).toHaveBeenCalledTimes(1);
  });

  it('descarta resposta que chega depois de sair e cancela o pedido em andamento', async () => {
    let liberar: (resposta: Response) => void = () => undefined;
    let sinalDoPedido: AbortSignal | undefined;
    vi.stubGlobal('fetch', (caminho: string, opcoes: RequestInit) => {
      if (caminho === '/api/logout') {
        return Promise.resolve(semCorpo());
      }
      sinalDoPedido = opcoes.signal ?? undefined;
      return new Promise<Response>((resolver) => {
        liberar = resolver;
      });
    });
    const cliente = criarClienteApi(() => undefined);
    const pedido = cliente.agora(sinal());
    await Promise.resolve();
    cliente.sair();
    expect(sinalDoPedido?.aborted).toBe(true);
    liberar(resposta(criarAgora()));
    await expect(pedido).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('espera o logout pendente antes de um novo login', async () => {
    const ordem: string[] = [];
    let terminarLogout: () => void = () => undefined;
    vi.stubGlobal('fetch', (caminho: string) => {
      ordem.push(`inicio ${caminho}`);
      if (caminho === '/api/logout') {
        return new Promise<Response>((resolver) => {
          terminarLogout = () => {
            ordem.push('fim logout');
            resolver(semCorpo());
          };
        });
      }
      return Promise.resolve(semCorpo());
    });
    const cliente = criarClienteApi(() => undefined);
    cliente.sair();
    const entrada = cliente.login('a', 'b');
    await Promise.resolve();
    expect(ordem).toEqual(['inicio /api/logout']);
    terminarLogout();
    await entrada;
    expect(ordem).toEqual(['inicio /api/logout', 'fim logout', 'inicio /api/login']);
  });

  it('valida o esquema da sessão', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(resposta({ usuario: 'a', admin: 'true', expira_em: 'x' })));
    expect((await erroDe(criarClienteApi(() => undefined).sessao())).tipo).toBe('esquema');
  });
});

function criarSessaoComum(): Record<string, unknown> {
  return criarSessao(false);
}
