import { useEffect, useRef } from 'react';

const SELETOR_FOCAVEIS = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

interface Opcoes {
  aberto: boolean;
  celular: boolean;
  onFechar: () => void;
}

export function useDetalheExpansivel({ aberto, celular, onFechar }: Opcoes) {
  const botao = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const painel = useRef<HTMLElement>(null);
  const itemRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (aberto && celular) {
      titulo.current?.focus();
    }
  }, [aberto, celular]);

  useEffect(() => {
    if (!aberto || !celular) {
      return undefined;
    }
    document.body.classList.add('rolagem-travada');
    return () => {
      document.body.classList.remove('rolagem-travada');
    };
  }, [aberto, celular]);

  useEffect(() => {
    const item = itemRef.current;
    if (!aberto || item === null) {
      return undefined;
    }
    const aoTeclar = (evento: globalThis.KeyboardEvent): void => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        evento.stopPropagation();
        onFechar();
        botao.current?.focus();
        return;
      }
      if (evento.key === 'Tab' && celular && painel.current !== null) {
        const focaveis = [...painel.current.querySelectorAll<HTMLElement>(SELETOR_FOCAVEIS)];
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (primeiro === undefined || ultimo === undefined) {
          return;
        }
        const ativo = document.activeElement;
        if (evento.shiftKey && (ativo === primeiro || ativo === titulo.current || !painel.current.contains(ativo))) {
          evento.preventDefault();
          ultimo.focus();
        } else if (!evento.shiftKey && (ativo === ultimo || ativo === titulo.current || !painel.current.contains(ativo))) {
          evento.preventDefault();
          primeiro.focus();
        }
      }
    };
    item.addEventListener('keydown', aoTeclar);
    return () => {
      item.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto, celular, onFechar]);

  const fecharComFoco = (): void => {
    onFechar();
    botao.current?.focus();
  };

  return { botao, titulo, painel, itemRef, fecharComFoco };
}
