import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CAMPOS_EMPRESA, CAMPOS_NAVIOS, Filtros } from '../../src/componentes/Filtros';
import type { Filtros as EstadoFiltros } from '../../src/dominio/filtros';

const base: EstadoFiltros = { periodo: '30', terminal: null, carga: null, sentido: null, empresa: null };
const SEM_OPCOES = { terminais: [], cargas: [], sentidos: [], empresas: [] };

describe('Filtros', () => {
  it('mantém visível o terminal selecionado que não existe nas opções da tela', () => {
    render(
      <Filtros
        filtros={{ ...base, terminal: 'TVV', carga: 'Celulose', sentido: 'desembarque' }}
        opcoes={SEM_OPCOES}
        campos={CAMPOS_NAVIOS}
        onMudar={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Terminal')).toHaveDisplayValue('TVV');
    expect(screen.getByLabelText('Tipo de carga')).toHaveDisplayValue('Celulose');
    expect(screen.getByLabelText('Sentido')).toHaveDisplayValue('desembarque');
  });

  it('não duplica o valor selecionado quando ele já está nas opções', () => {
    render(
      <Filtros
        filtros={{ ...base, terminal: 'TVV' }}
        opcoes={{ ...SEM_OPCOES, terminais: ['TVV', 'TPS'] }}
        campos={CAMPOS_NAVIOS}
        onMudar={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Terminal').querySelectorAll('option')).toHaveLength(3);
  });

  it('mostra só o campo Empresa quando a tela filtra só por empresa', () => {
    render(<Filtros filtros={base} opcoes={SEM_OPCOES} campos={CAMPOS_EMPRESA} onMudar={vi.fn()} />);
    expect(screen.getByLabelText('Empresa')).toBeInTheDocument();
    expect(screen.queryByLabelText('Terminal')).toBeNull();
    expect(screen.queryByLabelText('Período')).toBeNull();
    expect(screen.getByText('Busca por agência ou operador')).toBeInTheDocument();
  });

  it('oferece as empresas em uma lista de sugestões e guarda o texto digitado', () => {
    const onMudar = vi.fn();
    const { container } = render(
      <Filtros filtros={base} opcoes={{ ...SEM_OPCOES, empresas: ['MULTILIFT LTDA', 'MSC'] }} campos={CAMPOS_EMPRESA} onMudar={onMudar} />,
    );
    expect(container.querySelectorAll('datalist option')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Empresa'), { target: { value: 'multi' } });
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: 'multi' });
  });

  it('volta a empresa para nulo quando o campo é limpo', () => {
    const onMudar = vi.fn();
    render(<Filtros filtros={{ ...base, empresa: 'multi' }} opcoes={SEM_OPCOES} campos={CAMPOS_EMPRESA} onMudar={onMudar} />);
    fireEvent.change(screen.getByLabelText('Empresa'), { target: { value: '' } });
    expect(onMudar).toHaveBeenCalledWith({ ...base, empresa: null });
  });
});
