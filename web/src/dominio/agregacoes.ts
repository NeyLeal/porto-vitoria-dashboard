import type { DiaIndicadores, HoraBercos, Visita } from '../dados/tipos';
import { cargasCorrespondentes, diaDaVisita, type FiltrosCategoria } from './filtros';

export interface PontoDiario {
  dia: string;
  valor: number;
}

export interface ResumoToneladas {
  porMercadoria: Map<string, number>;
  porTerminal: Map<string, number>;
  porSentido: Map<string, number>;
}

export interface AgregadoHistorico extends ResumoToneladas {
  esperaMediaH: number | null;
  tempoAtracadoMedioH: number | null;
  atracacoes: number;
  esperaPorDia: PontoDiario[];
}

function acumular(mapa: Map<string, number>, chave: string, valor: number): void {
  mapa.set(chave, (mapa.get(chave) ?? 0) + valor);
}

function media(valores: readonly number[]): number | null {
  if (valores.length === 0) {
    return null;
  }
  return Math.round((valores.reduce((soma, valor) => soma + valor, 0) / valores.length) * 10) / 10;
}

export function topN(mapa: ReadonlyMap<string, number>, limite: number): [string, number][] {
  return [...mapa.entries()].sort((a, b) => b[1] - a[1]).slice(0, limite);
}

export function agregarVisitas(visitas: readonly Visita[], filtros: FiltrosCategoria): AgregadoHistorico {
  const porMercadoria = new Map<string, number>();
  const porTerminal = new Map<string, number>();
  const porSentido = new Map<string, number>();
  const esperas: number[] = [];
  const atracados: number[] = [];
  const esperaDia = new Map<string, number[]>();
  for (const visita of visitas) {
    if (visita.espera_barra_h !== null) {
      esperas.push(visita.espera_barra_h);
      const dia = diaDaVisita(visita);
      if (dia !== null) {
        esperaDia.set(dia, [...(esperaDia.get(dia) ?? []), visita.espera_barra_h]);
      }
    }
    if (visita.tempo_atracado_h !== null) {
      atracados.push(visita.tempo_atracado_h);
    }
    for (const carga of cargasCorrespondentes(visita.cargas, filtros)) {
      if (carga.unidade !== 't' || carga.quantidade === null) {
        continue;
      }
      acumular(porMercadoria, carga.mercadoria ?? 'Sem mercadoria', carga.quantidade);
      acumular(porTerminal, visita.terminal ?? 'Sem terminal', carga.quantidade);
      acumular(porSentido, carga.operacao ?? 'Sem sentido', carga.quantidade);
    }
  }
  const esperaPorDia = [...esperaDia.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dia, valores]) => ({ dia, valor: media(valores) ?? 0 }));
  return {
    esperaMediaH: media(esperas),
    tempoAtracadoMedioH: media(atracados),
    atracacoes: visitas.length,
    porMercadoria,
    porTerminal,
    porSentido,
    esperaPorDia,
  };
}

export function agregarDiario(dias: readonly DiaIndicadores[], diaInicio: string | null): AgregadoHistorico {
  const selecionados = dias
    .filter((dia) => diaInicio === null || dia.dia >= diaInicio)
    .sort((a, b) => a.dia.localeCompare(b.dia));
  const porMercadoria = new Map<string, number>();
  const porTerminal = new Map<string, number>();
  const porSentido = new Map<string, number>();
  const esperas: number[] = [];
  const esperaPorDia: PontoDiario[] = [];
  let atracacoes = 0;
  for (const dia of selecionados) {
    if (dia.espera_media_barra_h !== null) {
      esperas.push(dia.espera_media_barra_h);
      esperaPorDia.push({ dia: dia.dia, valor: dia.espera_media_barra_h });
    }
    atracacoes += dia.atracacoes ?? 0;
    for (const [chave, valor] of dia.toneladas_por_mercadoria) {
      acumular(porMercadoria, chave, valor);
    }
    for (const [chave, valor] of dia.toneladas_por_terminal) {
      acumular(porTerminal, chave, valor);
    }
    for (const [chave, valor] of dia.por_sentido) {
      acumular(porSentido, chave, valor);
    }
  }
  return {
    esperaMediaH: media(esperas),
    tempoAtracadoMedioH: null,
    atracacoes,
    porMercadoria,
    porTerminal,
    porSentido,
    esperaPorDia,
  };
}

export interface OcupacaoBerco {
  berco: string;
  pct: number;
  horas: number;
}

export function ocupacaoPorBerco(
  horas: readonly HoraBercos[],
  diaInicio: string | null,
  terminaisDosBercos: ReadonlyMap<string, string | null>,
  terminal: string | null,
): OcupacaoBerco[] {
  const total = new Map<string, number>();
  const ocupadas = new Map<string, number>();
  for (const hora of horas) {
    if (diaInicio !== null && hora.hora.slice(0, 10) < diaInicio) {
      continue;
    }
    for (const [berco, status] of hora.bercos) {
      if (terminal !== null && terminaisDosBercos.get(berco) !== terminal) {
        continue;
      }
      acumular(total, berco, 1);
      if (status === 'atracado') {
        acumular(ocupadas, berco, 1);
      }
    }
  }
  return [...total.entries()]
    .map(([berco, quantidade]) => ({
      berco,
      horas: quantidade,
      pct: Math.round(((ocupadas.get(berco) ?? 0) / quantidade) * 1000) / 10,
    }))
    .sort((a, b) => a.berco.localeCompare(b.berco, 'pt-BR', { numeric: true }));
}
