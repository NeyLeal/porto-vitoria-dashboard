import { useCallback, useEffect, useRef, useState } from 'react';
import { ehAborto } from './erros';
import { INTERVALO_ATUALIZACAO_MS } from './limites';

export type ResultadoCarga<T> = { tipo: 'ok'; dados: T } | { tipo: 'erro' } | { tipo: 'cancelado' };

export interface EstadoDados<T> {
  dados: T | null;
  erro: Error | null;
  carregando: boolean;
  recarregar: () => void;
  recarregarCom: (carregador: (sinal: AbortSignal) => Promise<T>) => Promise<ResultadoCarga<T>>;
}

interface Estado<T> {
  dados: T | null;
  erro: Error | null;
  carregando: boolean;
}

export function usePeriodico<T>(
  carregar: (sinal: AbortSignal) => Promise<T>,
  intervaloMs: number = INTERVALO_ATUALIZACAO_MS,
): EstadoDados<T> {
  const [estado, definirEstado] = useState<Estado<T>>({ dados: null, erro: null, carregando: true });
  const [origem, definirOrigem] = useState(() => carregar);
  const controlador = useRef<AbortController | null>(null);
  const sequencia = useRef(0);

  if (origem !== carregar) {
    definirOrigem(() => carregar);
    definirEstado({ dados: null, erro: null, carregando: true });
  }

  const executar = useCallback(
    (carregador: (sinal: AbortSignal) => Promise<T> = carregar): Promise<ResultadoCarga<T>> => {
      controlador.current?.abort();
      const atual = new AbortController();
      controlador.current = atual;
      sequencia.current += 1;
      const numero = sequencia.current;
      return carregador(atual.signal)
        .then((resultado): ResultadoCarga<T> => {
          if (numero !== sequencia.current) {
            return { tipo: 'cancelado' };
          }
          definirEstado({ dados: resultado, erro: null, carregando: false });
          return { tipo: 'ok', dados: resultado };
        })
        .catch((falha: unknown): ResultadoCarga<T> => {
          if (numero !== sequencia.current || ehAborto(falha)) {
            return { tipo: 'cancelado' };
          }
          const erro = falha instanceof Error ? falha : new Error('Falha desconhecida ao carregar os dados.');
          definirEstado((anterior) => ({ dados: anterior.dados, erro, carregando: false }));
          return { tipo: 'erro' };
        });
    },
    [carregar],
  );

  useEffect(() => {
    void executar();
    const temporizador = setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void executar();
      }
    }, intervaloMs);
    const aoMudarVisibilidade = (): void => {
      if (document.visibilityState === 'visible') {
        void executar();
      }
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      clearInterval(temporizador);
      sequencia.current += 1;
      controlador.current?.abort();
    };
  }, [executar, intervaloMs]);

  const recarregar = useCallback(() => {
    definirEstado((anterior) => ({ ...anterior, carregando: true }));
    void executar();
  }, [executar]);

  const recarregarCom = useCallback(
    (carregador: (sinal: AbortSignal) => Promise<T>) => executar(carregador),
    [executar],
  );

  return { ...estado, recarregar, recarregarCom };
}
