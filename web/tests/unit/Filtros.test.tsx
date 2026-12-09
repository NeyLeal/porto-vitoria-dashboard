import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Filtros } from '../../src/componentes/Filtros';
import type { Filtros as EstadoFiltros } from '../../src/dominio/filtros';

const base: EstadoFiltros = { periodo: '30', terminal: null, carga: null, sentido: null };

describe('Filtros', () => {
  it('mantém visível o terminal selecionado que não existe nas opções da tela', () => {
    render(
      <Filtros
        filtros={{ ...base, terminal: 'TVV', carga: 'Celulose', sentido: 'desembarque' }}
        opcoes={{ terminais: [], cargas: [], sentidos: [] }}
        mostrarPeriodo={false}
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
        opcoes={{ terminais: ['TVV', 'TPS'], cargas: [], sentidos: [] }}
        mostrarPeriodo={false}
        onMudar={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Terminal').querySelectorAll('option')).toHaveLength(3);
  });
});
