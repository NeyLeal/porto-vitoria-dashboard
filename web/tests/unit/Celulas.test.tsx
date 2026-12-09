import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Etiqueta, Progresso, TextoLongo } from '../../src/componentes/Celulas';

describe('Celulas', () => {
  it('mostra o texto da etiqueta com a classe do tom, sem depender só de cor', () => {
    render(<Etiqueta texto="Na barra" tom="amarelo" />);
    expect(screen.getByText('Na barra')).toHaveClass('etiqueta', 'etiqueta-amarelo');
  });

  it('mostra o progresso como barra com valor e porcentagem', () => {
    render(<Progresso valor={40} />);
    const barra = screen.getByRole('progressbar', { name: 'Progresso' });
    expect(barra).toHaveAttribute('value', '40');
    expect(barra).toHaveAttribute('max', '100');
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('limita a barra entre 0 e 100 e mostra traço sem valor', () => {
    const { rerender } = render(<Progresso valor={140} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '100');
    rerender(<Progresso valor={null} />);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('guarda o nome completo no title e mostra traço quando não há texto', () => {
    const nome = 'MULTILIFT OPERADOR PORTUÁRIO LTDA COM UM NOME MUITO LONGO PARA CABER EM UMA LINHA SÓ';
    const { rerender } = render(<TextoLongo texto={nome} />);
    expect(screen.getByTitle(nome)).toHaveTextContent(nome);
    expect(screen.getByTitle(nome)).toHaveClass('texto-longo');
    rerender(<TextoLongo texto={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
