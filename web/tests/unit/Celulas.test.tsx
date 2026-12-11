import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { validarAgora } from '../../src/dados/validar';
import { BarraProgresso, Etiqueta, ProgressoOperacao, TextoLongo, Tipo } from '../../src/componentes/Celulas';
import { criarAgora } from '../fixtures/dados';

const operacoes = validarAgora(criarAgora()).operacoes;

function operacaoDe(navio: string) {
  const operacao = operacoes.find((item) => item.navio === navio);
  if (operacao === undefined) {
    throw new Error('operação de teste ausente');
  }
  return operacao;
}

describe('Celulas', () => {
  it('mostra o texto da etiqueta com a classe do tom, sem depender só de cor', () => {
    render(<Etiqueta texto="Aguardando início" tom="amarelo" />);
    expect(screen.getByText('Aguardando início')).toHaveClass('etiqueta', 'etiqueta-amarelo');
  });

  it('mostra a barra com valor, máximo e porcentagem em texto', () => {
    render(<BarraProgresso percentual={40} rotulo="Progresso" textoAcessivel="quarenta por cento" />);
    const barra = screen.getByRole('progressbar', { name: 'Progresso' });
    expect(barra).toHaveAttribute('value', '40');
    expect(barra).toHaveAttribute('max', '100');
    expect(barra).toHaveAttribute('aria-valuetext', 'quarenta por cento');
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('limita a barra a 100 sem esconder o número real', () => {
    render(<BarraProgresso percentual={140} rotulo="Progresso" textoAcessivel="x" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '100');
    expect(screen.getByText('140%')).toBeInTheDocument();
  });

  it('mostra tipo com ícone escondido do leitor de tela e nome por escrito', () => {
    const { container } = render(<Tipo tipo="conteiner" />);
    expect(screen.getByText('Contêiner')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('mostra progresso com quantidades, faltam e texto acessível com por cento e faltam', () => {
    render(<ProgressoOperacao operacao={operacaoDe('ETHRA GOLD')} />);
    expect(screen.getByText('4.278 de 4.310 un · 9.500,5 de 9.605,0 t')).toBeInTheDocument();
    expect(screen.getByText('faltam 32 un · 104,5 t')).toBeInTheDocument();
    const barra = screen.getByRole('progressbar');
    expect(barra.getAttribute('aria-valuetext')).toMatch(/por cento/);
    expect(barra.getAttribute('aria-valuetext')).toMatch(/Faltam 32 unidades/);
  });

  it('mostra "Sem previsão" sem barra quando o previsto é zero', () => {
    render(<ProgressoOperacao operacao={operacaoDe('NORDIC SEA')} />);
    expect(screen.getByText('Sem previsão')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('12 un · 24,0 t')).toBeInTheDocument();
    expect(screen.queryByText(/faltam/)).toBeNull();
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
