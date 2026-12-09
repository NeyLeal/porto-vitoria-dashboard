import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Progresso } from '../../src/componentes/Celulas';
import { COLUNA_PROGRESSO } from '../../src/componentes/Tabela';
import { validarAgora } from '../../src/dados/validar';
import { montarLinhaDoTempo } from '../../src/dominio/linhaDoTempo';
import type { Movimentacao } from '../../src/dados/tipos';
import { criarAgora, criarAgoraComMovimentacao, MOVIMENTACOES_EXEMPLO, movimentacaoExemplo } from '../fixtures/dados';

function validar(movimentacao: unknown): Movimentacao | null {
  const bruto = criarAgora();
  const navios = bruto['navios'] as Record<string, unknown>[];
  const primeiro = navios[0];
  if (primeiro === undefined) {
    throw new Error('fixture sem navio');
  }
  primeiro['movimentacao'] = movimentacao;
  return validarAgora(bruto).navios[0]?.movimentacao ?? null;
}

function exemplo(nome: string): Movimentacao {
  const valor = validar(MOVIMENTACOES_EXEMPLO[nome]);
  if (valor === null) {
    throw new Error('exemplo inválido');
  }
  return valor;
}

describe('validação de movimentacao', () => {
  it('aceita o formato do contrato com unidade t, un e nula', () => {
    expect(exemplo('simples').unidade).toBe('t');
    expect(exemplo('unidades').unidade).toBe('un');
    expect(exemplo('semUnidade').unidade).toBeNull();
    expect(exemplo('simples')).toMatchObject({ total: 9664, movimentado: 7590, restante: 2074 });
    expect(exemplo('varias').cargas).toHaveLength(2);
  });

  it('trata unidade desconhecida como sem unidade', () => {
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), unidade: 'kg' })?.unidade).toBeNull();
  });

  it('devolve nulo quando o campo está ausente, nulo ou não é objeto', () => {
    expect(validar(undefined)).toBeNull();
    expect(validar(null)).toBeNull();
    expect(validar('texto')).toBeNull();
    expect(validar([1, 2])).toBeNull();
  });

  it('descarta a movimentação com números negativos, texto ou fora do limite sem derrubar o arquivo', () => {
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), total: -1 })).toBeNull();
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), movimentado: '5' })).toBeNull();
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), restante: null })).toBeNull();
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), total: 1e15 })).toBeNull();
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), progresso_pct: -4 })?.progresso_pct).toBeNull();
    expect(validar({ ...movimentacaoExemplo('t', 10, 5), progresso_pct: 'x' })?.progresso_pct).toBeNull();
  });

  it('ignora cargas inválidas e mantém as válidas', () => {
    const base = movimentacaoExemplo('t', 10, 5);
    const resultado = validar({
      ...base,
      cargas: [{ mercadoria: 'A', total: 5, movimentado: 1, restante: 4, progresso_pct: 20 }, { mercadoria: 'B', total: -2 }, 'x', null],
    });
    expect(resultado?.cargas.map((carga) => carga.mercadoria)).toEqual(['A']);
  });
});

describe('Progresso com movimentacao', () => {
  it('mostra as três linhas com milhar pt-BR e porcentagem da movimentação', () => {
    render(<Progresso valor={10} movimentacao={exemplo('simples')} />);
    expect(screen.getByText('78,5%')).toBeInTheDocument();
    const destaque = screen.getByText('7.590');
    expect(destaque.tagName).toBe('STRONG');
    expect(destaque).toHaveClass('progresso-movimentado');
    expect(destaque.parentElement).toHaveTextContent('7.590 de 9.664 t');
    expect(screen.getByText('Faltam 2.074 t')).toBeInTheDocument();
  });

  it('descreve a barra com texto acessível completo em toneladas', () => {
    render(<Progresso valor={10} movimentacao={exemplo('simples')} />);
    expect(screen.getByRole('progressbar', { name: 'Progresso' })).toHaveAttribute(
      'aria-valuetext',
      '78,5%, 7.590 de 9.664 toneladas movimentadas, faltam 2.074 toneladas',
    );
  });

  it('usa unidades por extenso e omite a unidade quando não há', () => {
    const { rerender } = render(<Progresso valor={null} movimentacao={exemplo('unidades')} />);
    expect(screen.getByText('45').parentElement).toHaveTextContent('45 de 120 un');
    expect(screen.getByText('Faltam 75 un')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      '37,5%, 45 de 120 unidades movimentadas, faltam 75 unidades',
    );
    rerender(<Progresso valor={null} movimentacao={exemplo('semUnidade')} />);
    expect(screen.getByText('250', { selector: 'strong' }).parentElement).toHaveTextContent(/^250 de 500$/);
    expect(screen.getByText('Faltam 250')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '50%, 250 de 500 movimentados, faltam 250');
  });

  it('mostra Concluído com visto quando não falta nada', () => {
    render(<Progresso valor={null} movimentacao={exemplo('concluida')} />);
    expect(screen.getByText('4.000', { selector: 'strong' }).parentElement).toHaveTextContent('4.000 de 4.000 t');
    expect(screen.getByText('Concluído')).toBeInTheDocument();
    expect(screen.queryByText(/Faltam/)).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toMatch(/concluído$/);
  });

  it('fica igual a antes sem movimentação, nula ou com total zero', () => {
    const { rerender, container } = render(<Progresso valor={40} />);
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuetext');
    expect(container.querySelector('.progresso-linha')).toBeNull();
    rerender(<Progresso valor={40} movimentacao={null} />);
    expect(container.querySelector('.progresso-linha')).toBeNull();
    rerender(<Progresso valor={40} movimentacao={{ ...exemplo('simples'), total: 0, movimentado: 0, restante: 0, progresso_pct: null }} />);
    expect(container.querySelector('.progresso-linha')).toBeNull();
    expect(screen.getByText('40%')).toBeInTheDocument();
    rerender(<Progresso valor={null} movimentacao={null} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('usa a porcentagem do navio quando a movimentação não traz a dela', () => {
    render(<Progresso valor={33} movimentacao={{ ...exemplo('simples'), progresso_pct: null }} />);
    expect(screen.getByText('33%')).toBeInTheDocument();
  });

  it('lista cada carga em um details quando há mais de uma, com título completo', async () => {
    const usuario = userEvent.setup();
    render(<Progresso valor={null} movimentacao={exemplo('varias')} />);
    const resumo = screen.getByText('2 cargas');
    const detalhes = resumo.closest('details');
    expect(detalhes).not.toHaveAttribute('open');
    await usuario.click(resumo);
    expect(detalhes).toHaveAttribute('open');
    const itens = screen.getAllByRole('listitem');
    expect(itens[0]).toHaveTextContent('Celulose: 5.764 de 9.664 t (59,6%)');
    expect(itens[1]?.getAttribute('title')).toContain('Carga Geral com um nome de mercadoria muito comprido');
  });

  it('não mostra details com uma só carga', () => {
    render(<Progresso valor={null} movimentacao={exemplo('simples')} />);
    expect(screen.queryByText(/cargas/)).toBeNull();
  });

  it('mostra nome de carga como texto, sem interpretar HTML', () => {
    const base = exemplo('varias');
    const carga = base.cargas[0];
    if (carga === undefined) {
      throw new Error('sem carga');
    }
    const { container } = render(
      <Progresso valor={null} movimentacao={{ ...base, cargas: [{ ...carga, mercadoria: '<img src=x onerror=alert(1)>' }, carga] }} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('cabeçalho e linha do tempo', () => {
  it('descreve a coluna Progresso com dica, como Agência e Operador', () => {
    expect(COLUNA_PROGRESSO.dica).toBe(
      'Quanto da carga já foi movimentado e quanto falta, calculado a partir do total e do % informados pela Vports',
    );
    expect(COLUNA_PROGRESSO.numerica).toBe(true);
  });

  it('leva a movimentação do navio atracado para o item da linha do tempo', () => {
    const agora = validarAgora(criarAgoraComMovimentacao());
    const itens = montarLinhaDoTempo(agora);
    const item = itens.find((candidato) => candidato.navio === 'NAVIO MOVIMENTACAO SIMPLES');
    expect(item?.movimentacao).toMatchObject({ total: 9664, movimentado: 7590 });
    expect(itens.find((candidato) => candidato.navio === 'NAVIO MOVIMENTACAO NULA')?.movimentacao).toBeNull();
    expect(itens.filter((candidato) => candidato.situacao !== 'atracado').every((candidato) => candidato.movimentacao === null)).toBe(true);
  });
});
