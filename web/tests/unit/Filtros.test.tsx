import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CAMPOS_EMPRESA, CAMPOS_HISTORICO, CAMPOS_NAVIOS, Filtros } from '../../src/componentes/Filtros';
import type { Filtros as EstadoFiltros } from '../../src/dominio/filtros';
import { botaoDaLista, escolherNaLista } from './ajudas';

const base: EstadoFiltros = { periodo: '30', terminal: null, carga: null, sentido: null, empresa: null };
const SEM_OPCOES = { terminais: [], cargas: [], sentidos: [], empresas: [] };

describe('Filtros', () => {
  it('mantém visível o valor selecionado que não existe nas opções da tela', () => {
    render(
      <Filtros
        filtros={{ ...base, terminal: 'TVV', carga: 'Celulose', sentido: 'desembarque', empresa: 'MSC' }}
        opcoes={SEM_OPCOES}
        campos={[...CAMPOS_NAVIOS]}
        onMudar={vi.fn()}
      />,
    );
    expect(botaoDaLista('Terminal')).toHaveTextContent('TVV');
    expect(botaoDaLista('Tipo de carga')).toHaveTextContent('Celulose');
    expect(botaoDaLista('Sentido')).toHaveTextContent('desembarque');
    expect(botaoDaLista('Empresa')).toHaveTextContent('MSC');
  });

  it('não duplica o valor selecionado quando ele já está nas opções', async () => {
    render(
      <Filtros
        filtros={{ ...base, terminal: 'TVV' }}
        opcoes={{ ...SEM_OPCOES, terminais: ['TVV', 'TPS'] }}
        campos={CAMPOS_NAVIOS}
        onMudar={vi.fn()}
      />,
    );
    await userEvent.setup().click(botaoDaLista('Terminal'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('usa a lista suspensa com pesquisa em todos os campos do histórico', () => {
    render(<Filtros filtros={base} opcoes={SEM_OPCOES} campos={CAMPOS_HISTORICO} onMudar={vi.fn()} />);
    for (const rotulo of ['Período', 'Terminal', 'Tipo de carga', 'Sentido', 'Empresa']) {
      expect(botaoDaLista(rotulo)).toHaveAttribute('aria-haspopup', 'listbox');
    }
    expect(document.querySelector('select')).toBeNull();
    expect(document.querySelector('input')).toBeNull();
  });

  it('mostra só o campo Empresa, sem texto de ajuda, quando a tela filtra só por empresa', () => {
    render(<Filtros filtros={base} opcoes={SEM_OPCOES} campos={CAMPOS_EMPRESA} onMudar={vi.fn()} />);
    expect(botaoDaLista('Empresa')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Terminal/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Período/ })).toBeNull();
    expect(screen.queryByText('Busca por agência ou operador')).toBeNull();
  });

  it('lista as empresas sem repetição e guarda a empresa escolhida', async () => {
    const onMudar = vi.fn();
    render(
      <Filtros filtros={base} opcoes={{ ...SEM_OPCOES, empresas: ['MULTILIFT LTDA', 'MSC'] }} campos={CAMPOS_EMPRESA} onMudar={onMudar} />,
    );
    const usuario = userEvent.setup();
    await usuario.click(botaoDaLista('Empresa'));
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todas as empresas', 'MULTILIFT LTDA', 'MSC']);
    await usuario.click(screen.getByRole('option', { name: 'MULTILIFT LTDA' }));
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: 'MULTILIFT LTDA' });
  });

  it('volta a empresa para nulo ao escolher Todas as empresas', async () => {
    const onMudar = vi.fn();
    render(<Filtros filtros={{ ...base, empresa: 'MSC' }} opcoes={{ ...SEM_OPCOES, empresas: ['MSC'] }} campos={CAMPOS_EMPRESA} onMudar={onMudar} />);
    await escolherNaLista(userEvent.setup(), 'Empresa', 'Todas as empresas');
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: null });
  });

  it('troca o período pela lista', async () => {
    const onMudar = vi.fn();
    render(<Filtros filtros={base} opcoes={SEM_OPCOES} campos={CAMPOS_HISTORICO} onMudar={onMudar} />);
    await escolherNaLista(userEvent.setup(), 'Período', 'Últimos 7 dias');
    expect(onMudar).toHaveBeenCalledWith({ ...base, periodo: '7' });
  });
});
