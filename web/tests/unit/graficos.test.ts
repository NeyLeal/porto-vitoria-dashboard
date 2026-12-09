import { describe, expect, it } from 'vitest';
import { validarAgora } from '../../src/dados/validar';
import { montarItensGantt } from '../../src/dominio/gantt';
import { descricaoItemGantt, opcaoBarras, opcaoGantt, opcaoLinha, opcaoOcupacao } from '../../src/graficos/opcoes';
import { CARGA_HTML, criarAgoraMalicioso } from '../fixtures/dados';

interface Tooltip {
  renderMode: string;
  formatter: (parametros: unknown) => string;
}

function tooltipDe(opcao: object): Tooltip {
  return (opcao as { tooltip: Tooltip }).tooltip;
}

describe('opcoes dos gráficos', () => {
  it('monta a série do Gantt a partir dos dados e mostra o horário de Brasília', () => {
    const itens = montarItensGantt(validarAgora(criarAgoraMalicioso()));
    const opcao = opcaoGantt(itens) as { useUTC: boolean; series: { data: unknown[] }[]; yAxis: { data: string[] } };
    expect(opcao.useUTC).toBe(true);
    expect(opcao.series[0]?.data).toHaveLength(itens.length);
    expect(opcao.yAxis.data).toEqual(['101', '102', '103', '104']);
  });

  it.each([
    ['gantt', (): object => opcaoGantt(montarItensGantt(validarAgora(criarAgoraMalicioso())))],
    ['linha', (): object => opcaoLinha([{ dia: '2026-12-09', valor: 3 }], 'Espera', 'h')],
    ['barras', (): object => opcaoBarras([['a', 1]], 'Série', 't')],
    ['ocupação', (): object => opcaoOcupacao([{ berco: '101', pct: 50, horas: 4 }])],
  ])('usa tooltip em texto simples no gráfico %s', (_nome, criar) => {
    const tooltip = tooltipDe(criar());
    expect(tooltip.renderMode).toBe('richText');
  });

  it('devolve o texto do tooltip do Gantt de forma literal, sem HTML interpretado', () => {
    const itens = montarItensGantt(validarAgora(criarAgoraMalicioso()));
    const opcao = opcaoGantt(itens);
    const dados = (opcao as { series: { data: { textoTooltip: string }[] }[] }).series[0]?.data ?? [];
    const texto = tooltipDe(opcao).formatter({ data: dados.find((dado) => dado.textoTooltip.includes('<img')) });
    expect(texto).toContain(CARGA_HTML);
    expect(texto).not.toContain('{');
    expect(tooltipDe(opcao).formatter({ data: { textoTooltip: 5 } })).toBe('');
    expect(tooltipDe(opcao).formatter({})).toBe('');
  });

  it('limpa chaves e quebras de linha no tooltip de barras e linha', () => {
    const barras = tooltipDe(opcaoBarras([['x', 1]], 'S', 't'));
    expect(barras.formatter([{ name: 'a{b}\nc', value: 3 }])).toBe('a b c: 3 t');
    expect(barras.formatter('x')).toBe('');
    const linha = tooltipDe(opcaoLinha([], 'S', 'h'));
    expect(linha.formatter([{ name: '09/12', value: 2 }])).toBe('09/12: 2 h');
  });

  it('descreve o item do Gantt em texto acessível', () => {
    const descricao = descricaoItemGantt({
      berco: '102',
      tipo: 'atracacao',
      descricao: 'MACAE',
      inicio: '2026-12-09T07:00:00-03:00',
      fim: '2026-12-10T05:00:00-03:00',
      progresso: 10,
    });
    expect(descricao).toBe('Berço 102: MACAE (Atracação), 09/12/2026 07:00 a 10/12/2026 05:00, progresso 10%');
  });

  it('habilita o texto alternativo de acessibilidade', () => {
    const opcao = opcaoBarras([['a', 1]], 'Série', 't') as { aria: { enabled: boolean } };
    expect(opcao.aria.enabled).toBe(true);
  });
});
