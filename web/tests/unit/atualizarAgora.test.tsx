import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  criarAgoraComVerificacao,
  erroApi,
  fetchPorRotas,
  resposta,
  rotasApi,
  type Manipulador,
  caminhoDaEntrada,
} from '../fixtures/dados';

const VERIFICADO_INICIAL = '2026-12-09T13:30:00-03:00';

function criarFetch(agora: Manipulador) {
  return vi.fn(fetchPorRotas({ ...rotasApi(), 'GET /api/agora': agora }));
}

async function montar(agora: Manipulador = () => resposta(criarAgoraComVerificacao(VERIFICADO_INICIAL))) {
  const simulado = criarFetch(agora);
  vi.stubGlobal('fetch', simulado);
  render(<App />);
  await screen.findByText('7 navios na lista');
  return simulado;
}

function botao(): HTMLElement {
  return screen.getByRole('button', { name: /Atualizar agora|Atualizando/ });
}

function retorno(): HTMLElement {
  return within(screen.getByRole('region', { name: 'Atualização dos dados' })).getAllByRole('status')[1] as HTMLElement;
}

function chamadasAgora(simulado: ReturnType<typeof criarFetch>): number {
  return simulado.mock.calls.filter(([entrada]) => caminhoDaEntrada(entrada) === '/api/agora').length;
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

describe('Atualizar agora', () => {
  it('tem o title combinado e não mostra retorno na carga inicial', async () => {
    await montar();
    expect(botao()).toHaveAttribute('title', 'Busca agora os dados mais recentes');
    expect(retorno()).toBeEmptyDOMElement();
  });

  it('desabilita o botão, mostra Atualizando… e ignora cliques repetidos', async () => {
    let liberar: (resposta: Response) => void = () => undefined;
    let primeira = true;
    const simulado = await montar(() => {
      if (primeira) {
        primeira = false;
        return resposta(criarAgoraComVerificacao(VERIFICADO_INICIAL));
      }
      return new Promise<Response>((resolver) => {
        liberar = resolver;
      });
    });
    const antes = chamadasAgora(simulado);
    fireEvent.click(botao());
    await waitFor(() => {
      expect(botao()).toBeDisabled();
    });
    expect(botao()).toHaveAttribute('aria-busy', 'true');
    expect(botao()).toHaveTextContent('Atualizando…');
    fireEvent.click(botao());
    fireEvent.click(botao());
    await act(async () => {
      liberar(resposta(criarAgoraComVerificacao(VERIFICADO_INICIAL)));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(botao()).not.toBeDisabled();
    });
    expect(botao()).toHaveTextContent('Atualizar agora');
    expect(chamadasAgora(simulado)).toBe(antes + 1);
  });

  it('sempre busca de novo, mesmo com dados recentes', async () => {
    const simulado = await montar();
    const antes = chamadasAgora(simulado);
    await clicar();
    await clicar();
    expect(chamadasAgora(simulado)).toBe(antes + 2);
  });

  it('anuncia dados novos em role status quando a hora da verificação mudou', async () => {
    let chamada = 0;
    await montar(() => {
      chamada += 1;
      return resposta(criarAgoraComVerificacao(chamada === 1 ? VERIFICADO_INICIAL : '2026-12-09T13:58:00-03:00'));
    });
    await clicar();
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:58');
    expect(retorno()).toHaveAttribute('role', 'status');
    expect(retorno()).toHaveAttribute('aria-atomic', 'true');
  });

  it('mostra a hora da última atualização quando nada mudou', async () => {
    await montar();
    await clicar();
    expect(retorno()).toHaveTextContent('Dados atualizados em 13:30');
    expect(retorno().textContent.length).toBeLessThan(40);
  });

  it('em erro mostra a mensagem e mantém os dados exibidos', async () => {
    let falhar = false;
    await montar(() => (falhar ? erroApi(500, 'erro_interno', 'Erro.') : resposta(criarAgoraComVerificacao(VERIFICADO_INICIAL))));
    falhar = true;
    await clicar();
    expect(retorno()).toHaveTextContent('Falha ao atualizar');
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
  });

  it('some depois de cerca de 8 segundos', async () => {
    await montar();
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
