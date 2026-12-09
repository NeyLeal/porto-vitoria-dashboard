import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Etiqueta, Progresso, Situacao, TextoLongo } from '../../src/componentes/Celulas';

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

  it.each([0, 10, 59.6, 100])('mostra barra e texto no mesmo bloco para %s', (valor) => {
    const { container } = render(<Progresso valor={valor} />);
    const bloco = container.querySelector('.progresso');
    expect(bloco).not.toBeNull();
    expect(bloco?.querySelector('progress')).not.toBeNull();
    expect(bloco?.querySelector('.progresso-texto')).toHaveTextContent(`${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(valor)}%`);
  });

  it('mostra 59,6% com vírgula', () => {
    render(<Progresso valor={59.6} />);
    expect(screen.getByText('59,6%')).toBeInTheDocument();
  });

  it('mostra o traço dentro do mesmo bloco do número, sem barra', () => {
    const { container } = render(<Progresso valor={null} />);
    expect(container.querySelector('.progresso .progresso-texto')).toHaveTextContent('—');
    expect(container.querySelector('progress')).toBeNull();
  });

  it('guarda o nome completo no title e mostra traço quando não há texto', () => {
    const nome = 'MULTILIFT OPERADOR PORTUÁRIO LTDA COM UM NOME MUITO LONGO PARA CABER EM UMA LINHA SÓ';
    const { rerender } = render(<TextoLongo texto={nome} />);
    expect(screen.getByTitle(nome)).toHaveTextContent(nome);
    expect(screen.getByTitle(nome)).toHaveClass('texto-longo');
    rerender(<TextoLongo texto={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('mostra o sentido como etiqueta abaixo da situacao, com o tom de cada sentido', () => {
    const { container } = render(<Situacao texto="Atracado" tom="azul" sentidos={['embarque']} />);
    expect(screen.getByText('Embarque')).toHaveClass('etiqueta', 'etiqueta-verde-agua');
    expect(container.querySelector('.situacao-sentidos')).not.toBeNull();
  });

  it('mostra duas etiquetas quando ha embarque e desembarque', () => {
    render(<Situacao texto="Atracado" tom="azul" sentidos={['embarque', 'desembarque']} />);
    expect(screen.getByText('Embarque')).toHaveClass('etiqueta-verde-agua');
    expect(screen.getByText('Desembarque')).toHaveClass('etiqueta-pessego');
  });

  it('nao mostra etiqueta de sentido sem sentido', () => {
    const { container } = render(<Situacao texto="Esperado" tom="roxo" sentidos={[]} />);
    expect(container.querySelectorAll('.etiqueta')).toHaveLength(1);
    expect(container.querySelector('.situacao-sentidos')).toBeNull();
  });
});
