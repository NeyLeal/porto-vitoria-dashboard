import { useSyncExternalStore } from 'react';

export const CONSULTA_CELULAR = '(max-width: 640px)';

function assinar(aoMudar: () => void): () => void {
  if (typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const consulta = window.matchMedia(CONSULTA_CELULAR);
  consulta.addEventListener('change', aoMudar);
  return () => {
    consulta.removeEventListener('change', aoMudar);
  };
}

function ler(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_CELULAR).matches;
}

export function useCelular(): boolean {
  return useSyncExternalStore(assinar, ler, () => false);
}
