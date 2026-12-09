import type { Movimentacao, UnidadeMovimentacao } from '../dados/tipos';
import { formatarNumero, formatarPorcentagem } from './formato';

const SIGLA: Record<UnidadeMovimentacao, string> = { t: 't', un: 'un' };
const EXTENSO: Record<UnidadeMovimentacao, string> = { t: 'toneladas', un: 'unidades' };

interface Quantidades {
  unidade: UnidadeMovimentacao | null;
  total: number;
  movimentado: number;
  restante: number;
}

export function temQuantidades(movimentacao: Movimentacao | null | undefined): movimentacao is Movimentacao {
  return movimentacao !== null && movimentacao !== undefined && movimentacao.total > 0;
}

export function concluida(quantidades: Pick<Quantidades, 'total' | 'restante'>): boolean {
  return quantidades.total > 0 && quantidades.restante <= 0;
}

function comUnidade(valor: string, unidade: UnidadeMovimentacao | null): string {
  return unidade === null ? valor : `${valor} ${SIGLA[unidade]}`;
}

export function partesMovimentado(quantidades: Quantidades): { movimentado: string; restoDoTexto: string } {
  return {
    movimentado: formatarNumero(quantidades.movimentado),
    restoDoTexto: ` de ${comUnidade(formatarNumero(quantidades.total), quantidades.unidade)}`,
  };
}

export function textoMovimentado(quantidades: Quantidades): string {
  const partes = partesMovimentado(quantidades);
  return `${partes.movimentado}${partes.restoDoTexto}`;
}

export function textoRestante(quantidades: Quantidades): string {
  return `Faltam ${comUnidade(formatarNumero(quantidades.restante), quantidades.unidade)}`;
}

export function porcentagemDe(movimentacao: Movimentacao, alternativa: number | null): number | null {
  return movimentacao.progresso_pct ?? alternativa;
}

export function porcentagemDaCarga(carga: Quantidades & { progresso_pct: number | null }): number | null {
  if (carga.progresso_pct !== null) {
    return carga.progresso_pct;
  }
  return carga.total > 0 ? Math.min(100, (carga.movimentado / carga.total) * 100) : null;
}

export function textoDaCarga(mercadoria: string, carga: Quantidades & { progresso_pct: number | null }): string {
  return `${mercadoria}: ${textoMovimentado(carga)} (${formatarPorcentagem(porcentagemDaCarga(carga))})`;
}

export function textoAcessivel(movimentacao: Movimentacao, porcentagem: number | null): string {
  const unidade = movimentacao.unidade;
  const medida = unidade === null ? '' : ` ${EXTENSO[unidade]}`;
  const participio = unidade === null ? 'movimentados' : 'movimentadas';
  const movimentado = `${formatarNumero(movimentacao.movimentado)} de ${formatarNumero(movimentacao.total)}${medida} ${participio}`;
  const situacao = concluida(movimentacao) ? 'concluído' : `faltam ${formatarNumero(movimentacao.restante)}${medida}`;
  return [formatarPorcentagem(porcentagem), movimentado, situacao].join(', ');
}
