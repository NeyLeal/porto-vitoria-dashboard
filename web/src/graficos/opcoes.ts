import type { CustomSeriesRenderItem } from 'echarts';
import type { EChartsCoreOption } from 'echarts/core';
import { graphic } from 'echarts/core';
import type { OcupacaoBerco, PontoDiario } from '../dominio/agregacoes';
import { formatarDataHora, formatarDia, limparTextoGrafico } from '../dominio/formato';
import type { ItemGantt } from '../dominio/gantt';

const DESLOCAMENTO_SAO_PAULO_MS = 3 * 60 * 60 * 1000;

export const ROTULO_TIPO_AGENDA: Record<ItemGantt['tipo'], string> = {
  atracacao: 'Atracação',
  manutencao: 'Manutenção',
  indisponivel: 'Indisponível',
};

const COR_TIPO: Record<ItemGantt['tipo'], string> = {
  atracacao: '#1d4ed8',
  manutencao: '#b45309',
  indisponivel: '#4b5563',
};

export function descricaoItemGantt(item: ItemGantt): string {
  const nome = limparTextoGrafico(item.descricao ?? ROTULO_TIPO_AGENDA[item.tipo]);
  const progresso = item.progresso === null ? '' : `, progresso ${String(Math.round(item.progresso))}%`;
  return `Berço ${limparTextoGrafico(item.berco)}: ${nome} (${ROTULO_TIPO_AGENDA[item.tipo]}), ${formatarDataHora(item.inicio)} a ${formatarDataHora(item.fim)}${progresso}`;
}

interface RetanguloGantt {
  type: 'rect';
  shape: { x: number; y: number; width: number; height: number };
  style: { fill: string; opacity?: number; stroke?: string; lineWidth?: number; lineDash?: number[] };
}

const criarDesenho = (tipos: readonly ItemGantt['tipo'][]): CustomSeriesRenderItem => (params, api) => {
  const categoria = api.value(0);
  const inicio = api.coord([api.value(1), categoria]);
  const fim = api.coord([api.value(2), categoria]);
  const progresso = Number(api.value(3));
  const tamanho = api.size?.([0, 1]);
  const altura = (Array.isArray(tamanho) ? Number(tamanho[1]) : 20) * 0.6;
  const x = Number(inicio[0]);
  const largura = Number(fim[0]) - x;
  const y = Number(inicio[1]) - altura / 2;
  const sistema = params.coordSys as unknown as { x: number; y: number; width: number; height: number };
  const retangulo = graphic.clipRectByRect({ x, y, width: largura, height: altura }, sistema);
  if (!retangulo) {
    return null;
  }
  const concluido = Number.isFinite(progresso) && progresso > 0 ? Math.max(0, Math.min(retangulo.x + retangulo.width, x + (largura * Math.min(progresso, 100)) / 100) - retangulo.x) : 0;
  const tipo = tipos[params.dataIndex] ?? 'atracacao';
  const estilo: RetanguloGantt['style'] =
    tipo === 'atracacao'
      ? { fill: COR_TIPO.atracacao }
      : { fill: COR_TIPO[tipo], stroke: '#111827', lineWidth: 2, lineDash: tipo === 'manutencao' ? [6, 3] : [2, 3] };
  const filhos: RetanguloGantt[] = [{ type: 'rect', shape: retangulo, style: estilo }];
  if (concluido > 0) {
    filhos.push({
      type: 'rect',
      shape: { ...retangulo, width: concluido },
      style: { fill: '#052e16', opacity: 0.55 },
    });
  }
  return { type: 'group', children: filhos };
};

export function opcaoGantt(itens: readonly ItemGantt[]): EChartsCoreOption {
  const bercos = [...new Set(itens.map((item) => item.berco))];
  const dados = itens.map((item) => ({
    name: limparTextoGrafico(item.descricao ?? ROTULO_TIPO_AGENDA[item.tipo]),
    value: [
      bercos.indexOf(item.berco),
      Date.parse(item.inicio) - DESLOCAMENTO_SAO_PAULO_MS,
      Date.parse(item.fim) - DESLOCAMENTO_SAO_PAULO_MS,
      item.progresso ?? 0,
    ],
    itemStyle: { color: COR_TIPO[item.tipo] },
    textoTooltip: descricaoItemGantt(item),
  }));
  return {
    useUTC: true,
    aria: {
      enabled: true,
      decal: { show: true },
      label: {
        description: `Linha do tempo com ${String(itens.length)} ocupações em ${String(bercos.length)} berços.`,
      },
    },
    tooltip: {
      renderMode: 'richText',
      formatter: (parametros: unknown): string => {
        const dado = (parametros as { data?: { textoTooltip?: unknown } }).data;
        return typeof dado?.textoTooltip === 'string' ? dado.textoTooltip : '';
      },
    },
    grid: { left: 70, right: 24, top: 16, bottom: 56, containLabel: false },
    xAxis: { type: 'time', axisLabel: { hideOverlap: true } },
    yAxis: {
      type: 'category',
      data: bercos.map(limparTextoGrafico),
      inverse: true,
      name: 'Berço',
    },
    series: [
      {
        type: 'custom',
        renderItem: criarDesenho(itens.map((item) => item.tipo)),
        encode: { x: [1, 2], y: 0 },
        data: dados,
      },
    ],
  };
}

export function opcaoLinha(pontos: readonly PontoDiario[], nomeSerie: string, unidade: string): EChartsCoreOption {
  return {
    aria: {
      enabled: true,
      decal: { show: true },
      label: { description: `${nomeSerie} por dia, ${String(pontos.length)} dias.` },
    },
    tooltip: {
      renderMode: 'richText',
      trigger: 'axis',
      formatter: (parametros: unknown): string => {
        const lista = Array.isArray(parametros) ? (parametros as { name?: unknown; value?: unknown }[]) : [];
        return lista
          .map((p) => `${limparTextoGrafico(String(p.name))}: ${String(p.value)} ${unidade}`)
          .join('\n');
      },
    },
    grid: { left: 48, right: 24, top: 24, bottom: 40 },
    xAxis: { type: 'category', data: pontos.map((ponto) => formatarDia(ponto.dia)) },
    yAxis: { type: 'value', name: unidade },
    series: [
      {
        type: 'line',
        name: limparTextoGrafico(nomeSerie),
        data: pontos.map((ponto) => ponto.valor),
        symbolSize: 8,
        lineStyle: { width: 3, color: '#1d4ed8' },
        itemStyle: { color: '#1d4ed8' },
      },
    ],
  };
}

export function opcaoBarras(
  entradas: readonly (readonly [string, number])[],
  nomeSerie: string,
  unidade: string,
): EChartsCoreOption {
  const rotulos = entradas.map(([nome]) => limparTextoGrafico(nome));
  return {
    aria: {
      enabled: true,
      decal: { show: true },
      label: { description: `${nomeSerie}: ${String(entradas.length)} categorias.` },
    },
    tooltip: {
      renderMode: 'richText',
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (parametros: unknown): string => {
        const lista = Array.isArray(parametros) ? (parametros as { name?: unknown; value?: unknown }[]) : [];
        return lista
          .map((p) => `${limparTextoGrafico(String(p.name))}: ${String(p.value)} ${unidade}`)
          .join('\n');
      },
    },
    grid: { left: 140, right: 32, top: 16, bottom: 32 },
    xAxis: { type: 'value', name: unidade },
    yAxis: { type: 'category', data: rotulos, inverse: true },
    series: [
      {
        type: 'bar',
        name: limparTextoGrafico(nomeSerie),
        data: entradas.map(([, valor]) => valor),
        itemStyle: { color: '#1d4ed8' },
      },
    ],
  };
}

export function opcaoOcupacao(ocupacao: readonly OcupacaoBerco[]): EChartsCoreOption {
  return opcaoBarras(
    ocupacao.map((item) => [`Berço ${item.berco}`, item.pct] as const),
    'Ocupação por berço',
    '%',
  );
}
