import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ListaSuspensa, type OpcaoLista } from '../../src/componentes/ListaSuspensa';

const OPCOES: OpcaoLista[] = [
  { valor: '', rotulo: 'Todos os terminais' },
  { valor: 'Vitória', rotulo: 'Vitória' },
  { valor: 'TVV', rotulo: 'TVV' },
  { valor: 'Praia Mole', rotulo: 'Praia Mole' },
];

function Exemplo({ onMudar = vi.fn() }: { onMudar?: (valor: string) => void }) {
  const [valor, definirValor] = useState('');
  return (
    <div>
      <ListaSuspensa
        rotulo="Terminal"
        valor={valor}
        opcoes={OPCOES}
        onMudar={(novo) => {
          definirValor(novo);
          onMudar(novo);
        }}
      />
      <button type="button">Fora</button>
    </div>
  );
}

const botao = (): HTMLElement => screen.getByRole('button', { name: /^Terminal/ });
const pesquisa = (): HTMLElement => screen.getByRole('combobox', { name: 'Pesquisar em Terminal' });

describe('ListaSuspensa', () => {
  it('começa fechada e mostra o valor atual no botão', () => {
    render(<Exemplo />);
    expect(botao()).toHaveAttribute('aria-expanded', 'false');
    expect(botao()).toHaveTextContent('Todos os terminais');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('ao abrir, leva o foco para a pesquisa e liga o botão à lista', async () => {
    render(<Exemplo />);
    await userEvent.setup().click(botao());
    expect(pesquisa()).toHaveFocus();
    expect(botao()).toHaveAttribute('aria-expanded', 'true');
    const lista = screen.getByRole('listbox', { name: 'Terminal' });
    expect(botao()).toHaveAttribute('aria-controls', lista.id);
    expect(pesquisa()).toHaveAttribute('aria-controls', lista.id);
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('filtra por trecho sem diferenciar caixa nem acento e mantém Todos no topo', async () => {
    render(<Exemplo />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.type(pesquisa(), 'VITORIA');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todos os terminais', 'Vitória']);
    await usuario.clear(pesquisa());
    await usuario.type(pesquisa(), 'mole');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todos os terminais', 'Praia Mole']);
  });

  it('avisa quando nada é encontrado, mostrando a busca só como texto', async () => {
    const { container } = render(<Exemplo />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.type(pesquisa(), '<img src=x onerror=alert(1)>');
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum resultado para “<img src=x onerror=alert(1)>”.');
    expect(container.querySelector('img')).toBeNull();
  });

  it('navega com as setas e escolhe com Enter, devolvendo o foco ao botão', async () => {
    const onMudar = vi.fn();
    render(<Exemplo onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.keyboard('{ArrowDown}{ArrowDown}');
    const opcoes = screen.getAllByRole('option');
    expect(pesquisa()).toHaveAttribute('aria-activedescendant', opcoes[2]?.id);
    await usuario.keyboard('{Enter}');
    expect(onMudar).toHaveBeenCalledWith('TVV');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(botao()).toHaveFocus();
    expect(botao()).toHaveTextContent('TVV');
  });

  it('volta ao fim com ArrowUp no começo e vai ao início e ao fim com Home e End', async () => {
    render(<Exemplo />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.keyboard('{ArrowUp}');
    const opcoes = screen.getAllByRole('option');
    expect(pesquisa()).toHaveAttribute('aria-activedescendant', opcoes[3]?.id);
    await usuario.keyboard('{Home}');
    expect(pesquisa()).toHaveAttribute('aria-activedescendant', opcoes[0]?.id);
    await usuario.keyboard('{End}');
    expect(pesquisa()).toHaveAttribute('aria-activedescendant', opcoes[3]?.id);
  });

  it('abre com a seta para baixo no botão', async () => {
    render(<Exemplo />);
    const usuario = userEvent.setup();
    botao().focus();
    await usuario.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(pesquisa()).toHaveFocus();
  });

  it('fecha com Escape sem mudar o valor e devolve o foco ao botão', async () => {
    const onMudar = vi.fn();
    render(<Exemplo onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(botao()).toHaveFocus();
    expect(onMudar).not.toHaveBeenCalled();
  });

  it('fecha ao clicar fora e ao sair com Tab', async () => {
    render(<Exemplo />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
    await usuario.click(botao());
    await usuario.tab();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('escolhe uma opção com o mouse e marca a opção escolhida', async () => {
    const onMudar = vi.fn();
    render(<Exemplo onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.click(screen.getByRole('option', { name: 'Praia Mole' }));
    expect(onMudar).toHaveBeenCalledWith('Praia Mole');
    await usuario.click(botao());
    expect(screen.getByRole('option', { name: /Praia Mole/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: /Todos os terminais/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('escolhe Todos para limpar o filtro', async () => {
    const onMudar = vi.fn();
    render(<Exemplo onMudar={onMudar} />);
    const usuario = userEvent.setup();
    await usuario.click(botao());
    await usuario.click(screen.getByRole('option', { name: 'TVV' }));
    await usuario.click(botao());
    await usuario.click(screen.getByRole('option', { name: 'Todos os terminais' }));
    expect(onMudar).toHaveBeenLastCalledWith('');
    expect(botao()).toHaveTextContent('Todos os terminais');
  });
});
