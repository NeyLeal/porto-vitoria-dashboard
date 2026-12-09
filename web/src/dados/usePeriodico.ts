import { useCallback, useEffect, useRef, useState } from 'react';
import { ehAborto } from './erros';
import { INTERVALO_ATUALIZACAO_MS } from './limites';

export interface EstadoDados<T> {
  dados: T | null;
  erro: Error | null;
  carregando: boolean;
  recarregar: () => void;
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

  const executar = useCallback(() => {
    controlador.current?.abort();
    const atual = new AbortController();
    controlador.current = atual;
    sequencia.current += 1;
    const numero = sequencia.current;
    carregar(atual.signal)
      .then((resultado) => {
        if (numero !== sequencia.current) {
          return;
        }
        definirEstado({ dados: resultado, erro: null, carregando: false });
      })
      .catch((falha: unknown) => {
        if (numero !== sequencia.current || ehAborto(falha)) {
          return;
        }
        const erro = falha instanceof Error ? falha : new Error('Falha desconhecida ao carregar os dados.');
        definirEstado((anterior) => ({ dados: anterior.dados, erro, carregando: false }));
      });
  }, [carregar]);

  useEffect(() => {
    executar();
    const temporizador = setInterval(executar, intervaloMs);
    return () => {
      clearInterval(temporizador);
      sequencia.current += 1;
      controlador.current?.abort();
    };
  }, [executar, intervaloMs]);

  const recarregar = useCallback(() => {
    definirEstado((anterior) => ({ ...anterior, carregando: true }));
    executar();
  }, [executar]);

  return { ...estado, recarregar };
}
