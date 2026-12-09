import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  BASE_TESTE,
  criarAgoraComVerificacao,
  fetchPorRotas,
  resposta,
  rotasCompletas,
  urlDaEntrada,
  type Rotas,
} from '../fixtures/dados';

const SHA = 'a'.repeat(40);
const URL_API = 'https://api.github.com/repos/NeyLeal/porto-vitoria-dashboard/commits/main';
const BASE_SHA = `https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/${SHA}/dados/`;
const VERIFICADO_INICIAL = '2026-12-09T13:30:00-03:00';

interface Cenario {
  normais: Rotas;
  porSha: Rotas;
  api: (init?: RequestInit) => Promise<Response>;
  base?: string;
  falhar?: boolean;
}

function criarFetch(cenario: Cenario) {
  return vi.fn((entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = urlDaEntrada(entrada);
    if (url.startsWith('https://api.github.com/')) {
      return cenario.api(init);
    }
    if (cenario.falhar === true) {
      return Promise.resolve(new Response('erro', { status: 500 }));
    }
    if (url.startsWith(BASE_SHA)) {
      return fetchPorRotas(cenario.porSha, BASE_SHA)(entrada);
    }
    return fetchPorRotas(cenario.normais, cenario.base ?? BASE_TESTE)(entrada);
  });
}

function cenarioBase(sobrescrever: Partial<Cenario> = {}): Cenario {
  const inicial = { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao(VERIFICADO_INICIAL) };
  return {
    normais: inicial,
    porSha: inicial,
    api: () => Promise.resolve(new Response(SHA, { status: 200 })),
    ...sobrescrever,
  };
}

async function montar(cenario: Cenario) {
  const simulado = criarFetch(cenario);
  vi.stubGlobal('fetch', simulado);
  render(<App baseDados={cenario.base ?? BASE_TESTE} />);
  await screen.findByText('7 navios na lista');
  return simulado;
}

function botao(): HTMLElement {
  return screen.getByRole('button', { name: /Atualizar agora|Atualizando/ });
}

function retorno(): HTMLElement {
  return within(screen.getByRole('region', { name: 'Atualização dos dados' })).getAllByRole('status')[1] as HTMLElement;
}

function chamadasApi(simulado: ReturnType<typeof criarFetch>): number {
  return simulado.mock.calls.filter(([entrada]) => urlDaEntrada(entrada).startsWith('https://api.github.com/')).length;
}

function chamadasAgora(simulado: ReturnType<typeof criarFetch>): string[] {
  return simulado.mock.calls
    .map(([entrada]) => urlDaEntrada(entrada))
    .filter((url) => url.endsWith('agora.json'));
}

async function clicar(): Promise<void> {
  fireEvent.click(botao());
  await waitFor(() => {
    expect(botao()).not.toBeDisabled();
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
  window.location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Atualizar agora: retorno ao clicar', () => {
  it('tem o title combinado e não usa a API na carga inicial', async () => {
    const simulado = await montar(cenarioBase());
    expect(botao()).toHaveAttribute(
      'title',
      'Busca dados novos se a última atualização tiver mais de 20 min',
    );
    expect(chamadasApi(simulado)).toBe(0);
    expect(retorno()).toBeEmptyDOMElement();
  });

  it('desabilita o botão, mostra o indicador e Atualizando… e ignora cliques repetidos', async () => {
    let liberar: (resposta: Response) => void = () => undefined;
    const simulado = await montar(
      cenarioBase({
        api: () =>
          new Promise<Response>((resolver) => {
            liberar = resolver;
          }),
      }),
    );
    const antes = chamadasAgora(simulado).length;
    fireEvent.click(botao());
    await waitFor(() => {
      expect(botao()).toBeDisabled();
    });
    expect(botao()).toHaveAttribute('aria-busy', 'true');
    expect(botao()).toHaveTextContent('Atualizando…');
    expect(botao().querySelector('.girando')).not.toBeNull();
    fireEvent.click(botao());
    fireEvent.click(botao());
    expect(chamadasApi(simulado)).toBe(1);
    await act(async () => {
      liberar(new Response(SHA, { status: 200 }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(botao()).not.toBeDisabled();
    });
    expect(botao()).toHaveAttribute('aria-busy', 'false');
    expect(botao()).toHaveTextContent('Atualizar agora');
    expect(chamadasApi(simulado)).toBe(1);
    expect(chamadasAgora(simulado)).toHaveLength(antes + 1);
  });

  it('anuncia dados novos em role status quando verificado_em mudou', async () => {
    const simulado = await montar(
      cenarioBase({
        porSha: { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T13:58:00-03:00') },
      }),
    );
    await clicar();
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:58');
    expect(retorno()).toHaveAttribute('role', 'status');
    expect(retorno()).toHaveAttribute('aria-atomic', 'true');
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_SHA}agora.json`);
  });

  it('mostra a hora da última atualização quando nada mudou', async () => {
    await montar(cenarioBase());
    await clicar();
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:30');
    expect(retorno().textContent.length).toBeLessThan(40);
  });

  it('com exatamente 20 minutos não faz nenhum pedido e mostra a hora da última atualização', async () => {
    const rotas = { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T13:40:00-03:00') };
    const simulado = await montar(cenarioBase({ normais: rotas, porSha: rotas }));
    const antes = simulado.mock.calls.length;
    fireEvent.click(botao());
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:40');
    expect(botao()).not.toBeDisabled();
    expect(simulado.mock.calls).toHaveLength(antes);
    expect(chamadasApi(simulado)).toBe(0);
  });

  it('com 21 minutos força a atualização pelo commit', async () => {
    const rotas = { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T13:39:00-03:00') };
    const simulado = await montar(cenarioBase({ normais: rotas, porSha: rotas }));
    await clicar();
    expect(chamadasApi(simulado)).toBe(1);
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_SHA}agora.json`);
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:39');
  });

  it('em erro mostra a mensagem e mantém os dados exibidos', async () => {
    const cenario = cenarioBase();
    await montar(cenario);
    cenario.falhar = true;
    await clicar();
    expect(retorno()).toHaveTextContent('Falha ao atualizar');
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
  });

  it('some depois de cerca de 8 segundos', async () => {
    await montar(cenarioBase());
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    fireEvent.click(botao());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:30');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:30');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    expect(retorno()).toBeEmptyDOMElement();
  });
});

describe('Atualizar agora: uso da API do GitHub', () => {
  it('pede o commit de main sem credenciais e com o formato sha', async () => {
    const simulado = await montar(cenarioBase());
    await clicar();
    const chamada = simulado.mock.calls.find(([entrada]) => urlDaEntrada(entrada) === URL_API);
    expect(chamada).toBeDefined();
    const init = chamada?.[1];
    expect(init?.credentials).toBe('omit');
    expect(init?.headers).toEqual({ Accept: 'application/vnd.github.sha' });
    expect(init?.referrerPolicy).toBe('no-referrer');
  });

  it('com sha válido busca todos os arquivos pelo commit', async () => {
    const simulado = await montar(cenarioBase());
    await clicar();
    const urls = simulado.mock.calls.map(([entrada]) => urlDaEntrada(entrada));
    expect(urls).toContain(`${BASE_SHA}agora.json`);
    expect(urls).toContain(`${BASE_SHA}coleta.json`);
  });

  it('com 403 cai na recarga normal sem mensagem de erro', async () => {
    const simulado = await montar(
      cenarioBase({ api: () => Promise.resolve(new Response('limite', { status: 403 })) }),
    );
    const antes = chamadasAgora(simulado).length;
    await clicar();
    expect(chamadasAgora(simulado)).toHaveLength(antes + 1);
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_TESTE}agora.json`);
    expect(retorno()).not.toHaveTextContent('Falha ao atualizar');
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:30');
  });

  it('com falha de rede na API cai na recarga normal sem mensagem de erro', async () => {
    const simulado = await montar(cenarioBase({ api: () => Promise.reject(new TypeError('rede')) }));
    await clicar();
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_TESTE}agora.json`);
    expect(retorno()).not.toHaveTextContent('Falha ao atualizar');
  });

  it.each(['zzzz', 'a'.repeat(39), 'a'.repeat(41), 'A'.repeat(40), '../../etc/passwd', `${'a'.repeat(38)}/..`, '', '{"sha":"x"}'])(
    'recusa o sha %j e usa a recarga normal',
    async (corpo) => {
      const simulado = await montar(cenarioBase({ api: () => Promise.resolve(new Response(corpo, { status: 200 })) }));
      await clicar();
      const urls = simulado.mock.calls.map(([entrada]) => urlDaEntrada(entrada));
      expect(urls.every((url) => !url.includes(corpo) || corpo === '')).toBe(true);
      expect(urls.some((url) => url.startsWith(BASE_SHA))).toBe(false);
      expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_TESTE}agora.json`);
    },
  );

  it('se a busca pelo commit falhar usa a recarga normal', async () => {
    const simulado = await montar(cenarioBase({ porSha: {} }));
    await clicar();
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_TESTE}agora.json`);
    expect(retorno()).not.toHaveTextContent('Falha ao atualizar');
  });

  it('não chama a API quando VITE_DADOS_URL não é do raw.githubusercontent.com', async () => {
    const base = 'https://dados.exemplo.com/pasta/';
    const rotas = { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao(VERIFICADO_INICIAL) };
    const simulado = await montar(cenarioBase({ base, normais: rotas }));
    await clicar();
    expect(chamadasApi(simulado)).toBe(0);
    expect(chamadasAgora(simulado).at(-1)).toBe(`${base}agora.json`);
  });

  it('usa a API no máximo uma vez a cada 30 segundos', async () => {
    const simulado = await montar(cenarioBase());
    await clicar();
    expect(chamadasApi(simulado)).toBe(1);
    vi.setSystemTime(new Date(Date.parse(AGORA_ISO) + 10_000));
    await clicar();
    expect(chamadasApi(simulado)).toBe(1);
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_TESTE}agora.json`);
    vi.setSystemTime(new Date(Date.parse(AGORA_ISO) + 31_000));
    await clicar();
    expect(chamadasApi(simulado)).toBe(2);
    expect(chamadasAgora(simulado).at(-1)).toBe(`${BASE_SHA}agora.json`);
  });

  it('a resposta da API nunca vira texto na tela', async () => {
    await montar(cenarioBase({ api: () => Promise.resolve(resposta({ message: '<img src=x onerror=alert(1)>' }, 403)) }));
    await clicar();
    expect(document.body.innerHTML).not.toContain('onerror');
  });
});
