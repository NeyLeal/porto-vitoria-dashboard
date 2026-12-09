import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePeriodico } from '../../src/dados/usePeriodico';

const CINCO_MINUTOS = 5 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePeriodico', () => {
  it('carrega ao montar e busca de novo a cada 5 minutos', async () => {
    const carregar = vi.fn((): Promise<number> => Promise.resolve(1));
    const { result } = renderHook(() => usePeriodico(carregar));
    expect(result.current.carregando).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.dados).toBe(1);
    expect(result.current.carregando).toBe(false);
    expect(carregar).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CINCO_MINUTOS);
    });
    expect(carregar).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CINCO_MINUTOS);
    });
    expect(carregar).toHaveBeenCalledTimes(3);
  });

  it('para de buscar ao desmontar e aborta a busca em andamento', async () => {
    let sinalRecebido: AbortSignal | null = null;
    const carregar = vi.fn((sinal: AbortSignal): Promise<number> => {
      sinalRecebido = sinal;
      return new Promise(() => undefined);
    });
    const { unmount } = renderHook(() => usePeriodico(carregar));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    unmount();
    expect((sinalRecebido as AbortSignal | null)?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(CINCO_MINUTOS * 3);
    expect(carregar).toHaveBeenCalledTimes(1);
  });

  it('aborta a busca lenta anterior e descarta a resposta atrasada, sem sobreposição', async () => {
    const sinais: AbortSignal[] = [];
    const resolvers: ((valor: string) => void)[] = [];
    const carregar = vi.fn((sinal: AbortSignal): Promise<string> => {
      sinais.push(sinal);
      return new Promise((resolver) => {
        resolvers.push(resolver);
      });
    });
    const { result } = renderHook(() => usePeriodico(carregar));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CINCO_MINUTOS);
    });
    expect(carregar).toHaveBeenCalledTimes(2);
    expect(sinais[0]?.aborted).toBe(true);
    expect(sinais[1]?.aborted).toBe(false);
    await act(async () => {
      resolvers[0]?.('antiga');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.dados).toBeNull();
    await act(async () => {
      resolvers[1]?.('nova');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.dados).toBe('nova');
  });

  it('mantém os últimos dados bons quando uma atualização falha e se recupera na seguinte', async () => {
    const carregar = vi
      .fn<(sinal: AbortSignal) => Promise<string>>()
      .mockResolvedValueOnce('bom')
      .mockRejectedValueOnce(new Error('falhou'))
      .mockResolvedValueOnce('recuperado');
    const { result } = renderHook(() => usePeriodico(carregar));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CINCO_MINUTOS);
    });
    expect(result.current.dados).toBe('bom');
    expect(result.current.erro?.message).toBe('falhou');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CINCO_MINUTOS);
    });
    expect(result.current.dados).toBe('recuperado');
    expect(result.current.erro).toBeNull();
  });

  it('não trata aborto como erro e permite recarregar manualmente', async () => {
    const carregar = vi
      .fn<(sinal: AbortSignal) => Promise<string>>()
      .mockRejectedValueOnce(new DOMException('abortado', 'AbortError'))
      .mockResolvedValueOnce('ok');
    const { result } = renderHook(() => usePeriodico(carregar));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.erro).toBeNull();
    act(() => {
      result.current.recarregar();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.dados).toBe('ok');
  });
});
