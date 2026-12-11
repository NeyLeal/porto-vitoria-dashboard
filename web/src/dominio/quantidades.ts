import type { Operacao, Porao, Producao } from '../dados/tipos';
import { formatarPorcentagemPorExtenso } from './formato';

const formatadorUnidades = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const formatadorToneladas = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const TURNOS = ['01h', '07h', '13h', '19h'] as const;
export const DIAS_PRODUCAO = 3;

export function formatarUnidades(valor: number): string {
  return formatadorUnidades.format(valor);
}

export function formatarToneladas(kg: number): string {
  return formatadorToneladas.format(kg / 1000);
}

export function semPrevisao(operacao: Operacao): boolean {
  return operacao.previsto.unidades === 0 && operacao.previsto.kg === 0;
}

export function textoRealizado(operacao: Operacao): string {
  const { previsto, realizado } = operacao;
  if (semPrevisao(operacao)) {
    return `${formatarUnidades(realizado.unidades)} un · ${formatarToneladas(realizado.kg)} t`;
  }
  return `${formatarUnidades(realizado.unidades)} de ${formatarUnidades(previsto.unidades)} un · ${formatarToneladas(realizado.kg)} de ${formatarToneladas(previsto.kg)} t`;
}

export function textoFaltam(operacao: Operacao): string {
  const { saldo } = operacao;
  return `faltam ${formatarUnidades(Math.max(0, saldo.unidades))} un · ${formatarToneladas(Math.max(0, saldo.kg))} t`;
}

export function textoAcessivel(operacao: Operacao): string {
  const { previsto, realizado, saldo } = operacao;
  if (semPrevisao(operacao)) {
    return `Sem previsão. Realizado: ${formatarUnidades(realizado.unidades)} unidades e ${formatarToneladas(realizado.kg)} toneladas.`;
  }
  return `${formatarPorcentagemPorExtenso(operacao.progresso_pct)}. ${formatarUnidades(realizado.unidades)} de ${formatarUnidades(previsto.unidades)} unidades e ${formatarToneladas(realizado.kg)} de ${formatarToneladas(previsto.kg)} toneladas. Faltam ${formatarUnidades(Math.max(0, saldo.unidades))} unidades e ${formatarToneladas(Math.max(0, saldo.kg))} toneladas.`;
}

export function limitarBarra(percentual: number): number {
  return Math.min(100, Math.max(0, percentual));
}

export function percentualPorao(porao: Porao): number {
  return porao.planejado_kg > 0 ? (porao.conferido_kg / porao.planejado_kg) * 100 : 0;
}

export interface TotalPoroes {
  planejado_kg: number;
  conferido_kg: number;
  saldo_kg: number;
  percentual: number;
}

export function totalizarPoroes(poroes: readonly Porao[]): TotalPoroes {
  const planejado = poroes.reduce((soma, porao) => soma + porao.planejado_kg, 0);
  const conferido = poroes.reduce((soma, porao) => soma + porao.conferido_kg, 0);
  const saldo = poroes.reduce((soma, porao) => soma + porao.saldo_kg, 0);
  return {
    planejado_kg: planejado,
    conferido_kg: conferido,
    saldo_kg: saldo,
    percentual: planejado > 0 ? (conferido / planejado) * 100 : 0,
  };
}

export function textoPorao(porao: Porao): string {
  return `${formatarToneladas(porao.conferido_kg)} de ${formatarToneladas(porao.planejado_kg)} t`;
}

export function textoSaldoPorao(saldoKg: number): string {
  return `saldo ${formatarToneladas(Math.max(0, saldoKg))} t`;
}

export interface ProducaoPorao {
  porao: string | null;
  unidades: number | null;
  kg: number | null;
}

export interface CelulaTurno {
  unidades: number;
  kg: number;
  semProducao: boolean;
  porPorao: ProducaoPorao[];
}

export interface DiaProducao {
  data: string;
  turnos: Record<string, CelulaTurno | undefined>;
}

export function ultimosDiasProducao(producao: readonly Producao[], maximo = DIAS_PRODUCAO): DiaProducao[] {
  const datas = [...new Set(producao.map((item) => item.data))].sort().reverse().slice(0, maximo);
  return datas.map((data) => {
    const turnos: Record<string, CelulaTurno | undefined> = {};
    for (const turno of TURNOS) {
      const itens = producao.filter((item) => item.data === data && item.periodo === turno);
      if (itens.length === 0) {
        continue;
      }
      turnos[turno] = {
        unidades: itens.reduce((soma, item) => soma + (item.unidades ?? 0), 0),
        kg: itens.reduce((soma, item) => soma + (item.kg ?? 0), 0),
        semProducao: itens.every((item) => item.unidades === null && item.kg === null),
        porPorao: itens.map((item) => ({ porao: item.porao, unidades: item.unidades, kg: item.kg })),
      };
    }
    return { data, turnos };
  });
}
