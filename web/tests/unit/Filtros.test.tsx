import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Filtros } from '../../src/componentes/Filtros';
import { FILTROS_INICIAIS } from '../../src/dominio/operacoes';
import { botaoDaLista, escolherNaLista, pesquisarNaLista } from './ajudas';

describe('Filtros', () => {
  it('mostra os quatro filtros do painel', () => {
    render(<Filtros filtros={FILTROS_INICIAIS} operadores={['MULTILIFT']} terminais={['Capuaba']} onMudar={vi.fn()} />);
    expect(botaoDaLista('Operador')).toHaveTextContent('Todos os operadores');
    expect(botaoDaLista('Terminal')).toHaveTextContent('Todos os terminais');
    expect(botaoDaLista('Tipo')).toHaveTextContent('Todos os tipos');
    expect(botaoDaLista('Situação')).toHaveTextContent('Todas as situações');
  });

  it('mantém visível o terminal selecionado que não existe nas opções', () => {
    render(<Filtros filtros={{ ...FILTROS_INICIAIS, terminal: 'TVV' }} operadores={[]} terminais={[]} onMudar={vi.fn()} />);
    expect(botaoDaLista('Terminal')).toHaveTextContent('TVV');
  });

  it('não duplica o terminal selecionado quando ele já está nas opções', async () => {
    render(<Filtros filtros={{ ...FILTROS_INICIAIS, terminal: 'TVV' }} operadores={[]} terminais={['TVV', 'Capuaba']} onMudar={vi.fn()} />);
    await userEvent.setup().click(botaoDaLista('Terminal'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('oferece Volume, Contêiner e Veículo no tipo', async () => {
    render(<Filtros filtros={FILTROS_INICIAIS} operadores={[]} terminais={[]} onMudar={vi.fn()} />);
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
    const { rerender } = render(<Filtros filtros={FILTROS_INICIAIS} operadores={[]} terminais={[]} onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Tipo', 'Contêiner');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, tipo: 'conteiner' });
    await escolherNaLista(usuario, 'Situação', 'Encerrada');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, situacao: 'encerrada' });
    rerender(<Filtros filtros={{ ...FILTROS_INICIAIS, tipo: 'conteiner' }} operadores={[]} terminais={[]} onMudar={onMudar} />);
    await escolherNaLista(usuario, 'Tipo', 'Todos os tipos');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, tipo: null });
  });

  it('coloca o operador antes do terminal', () => {
    render(<Filtros filtros={FILTROS_INICIAIS} operadores={['MULTILIFT']} terminais={['Capuaba']} onMudar={vi.fn()} />);
    const posicao = botaoDaLista('Operador').compareDocumentPosition(botaoDaLista('Terminal'));
    expect(posicao & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('mantém visível o operador selecionado que não existe nas opções', () => {
    render(<Filtros filtros={{ ...FILTROS_INICIAIS, operador: 'PORTMAC' }} operadores={[]} terminais={[]} onMudar={vi.fn()} />);
    expect(botaoDaLista('Operador')).toHaveTextContent('PORTMAC');
  });

  it('não duplica o operador selecionado quando ele já está nas opções', async () => {
    const filtros = { ...FILTROS_INICIAIS, operador: 'PORTMAC' };
    render(<Filtros filtros={filtros} operadores={['MULTILIFT', 'PORTMAC']} terminais={[]} onMudar={vi.fn()} />);
    await userEvent.setup().click(botaoDaLista('Operador'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('guarda o operador escolhido e volta a nulo em "Todos os operadores"', async () => {
    const onMudar = vi.fn();
    const operadores = ['MULTILIFT', 'PORTMAC'];
    const { rerender } = render(<Filtros filtros={FILTROS_INICIAIS} operadores={operadores} terminais={[]} onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Operador', 'PORTMAC');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, operador: 'PORTMAC' });
    rerender(<Filtros filtros={{ ...FILTROS_INICIAIS, operador: 'PORTMAC' }} operadores={operadores} terminais={[]} onMudar={onMudar} />);
    await escolherNaLista(usuario, 'Operador', 'Todos os operadores');
    expect(onMudar).toHaveBeenLastCalledWith({ ...FILTROS_INICIAIS, operador: null });
  });

  it('pesquisa no operador como no terminal', async () => {
    render(<Filtros filtros={FILTROS_INICIAIS} operadores={['MULTILIFT', 'PORTMAC']} terminais={[]} onMudar={vi.fn()} />);
    await pesquisarNaLista(userEvent.setup(), 'Operador', 'port');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todos os operadores', 'PORTMAC']);
  });
});
