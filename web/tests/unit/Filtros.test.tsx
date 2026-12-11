import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Filtros } from '../../src/componentes/Filtros';
import { FILTROS_INICIAIS } from '../../src/dominio/operacoes';
import { botaoDaLista, escolherNaLista } from './ajudas';

describe('Filtros', () => {
  it('mostra os três filtros do painel', () => {
    render(<Filtros filtros={FILTROS_INICIAIS} terminais={['Capuaba']} onMudar={vi.fn()} />);
    expect(botaoDaLista('Terminal')).toHaveTextContent('Todos os terminais');
    expect(botaoDaLista('Tipo')).toHaveTextContent('Todos os tipos');
    expect(botaoDaLista('Situação')).toHaveTextContent('Todas as situações');
  });

  it('mantém visível o terminal selecionado que não existe nas opções', () => {
    render(<Filtros filtros={{ ...FILTROS_INICIAIS, terminal: 'TVV' }} terminais={[]} onMudar={vi.fn()} />);
    expect(botaoDaLista('Terminal')).toHaveTextContent('TVV');
  });

  it('não duplica o terminal selecionado quando ele já está nas opções', async () => {
    render(<Filtros filtros={{ ...FILTROS_INICIAIS, terminal: 'TVV' }} terminais={['TVV', 'Capuaba']} onMudar={vi.fn()} />);
    await userEvent.setup().click(botaoDaLista('Terminal'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('oferece Volume, Contêiner e Veículo no tipo', async () => {
    render(<Filtros filtros={FILTROS_INICIAIS} terminais={[]} onMudar={vi.fn()} />);
    await userEvent.setup().click(botaoDaLista('Tipo'));
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      'Todos os tipos',
      'Volume',
      'Contêiner',
      'Veículo',
    ]);
  });

  it('guarda a escolha de tipo e de situação e volta a nulo em "Todos"', async () => {
    const onMudar = vi.fn();
    const { rerender } = render(<Filtros filtros={FILTROS_INICIAIS} terminais={[]} onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Tipo', 'Contêiner');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, tipo: 'conteiner' });
    await escolherNaLista(usuario, 'Situação', 'Encerrada');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, situacao: 'encerrada' });
    rerender(<Filtros filtros={{ ...FILTROS_INICIAIS, tipo: 'conteiner' }} terminais={[]} onMudar={onMudar} />);
    await escolherNaLista(usuario, 'Tipo', 'Todos os tipos');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, tipo: null });
  });
});
