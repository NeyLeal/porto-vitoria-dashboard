import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CAMPOS_NAVIOS, Filtros } from '../../src/componentes/Filtros';
import type { Filtros as EstadoFiltros } from '../../src/dominio/filtros';
import { botaoDaLista, escolherNaLista } from './ajudas';

const base: EstadoFiltros = { terminal: null, carga: null, sentido: null, empresa: null };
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

  it('lista as empresas sem repetição e guarda a empresa escolhida', async () => {
    const onMudar = vi.fn();
    render(
      <Filtros filtros={base} opcoes={{ ...SEM_OPCOES, empresas: ['MULTILIFT LTDA', 'MSC'] }} campos={['empresa']} onMudar={onMudar} />,
    );
    const usuario = userEvent.setup();
    await usuario.click(botaoDaLista('Empresa'));
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todas as empresas', 'MULTILIFT LTDA', 'MSC']);
    await usuario.click(screen.getByRole('option', { name: 'MULTILIFT LTDA' }));
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: 'MULTILIFT LTDA' });
  });

  it('volta a empresa para nulo ao escolher Todas as empresas', async () => {
    const onMudar = vi.fn();
    render(<Filtros filtros={{ ...base, empresa: 'MSC' }} opcoes={{ ...SEM_OPCOES, empresas: ['MSC'] }} campos={['empresa']} onMudar={onMudar} />);
    await escolherNaLista(userEvent.setup(), 'Empresa', 'Todas as empresas');
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: null });
  });
});
