import type { TomEtiqueta } from './Celulas';
import type { Carga, Situacao, StatusBerco } from '../dados/tipos';
import { formatarNumero, SEM_VALOR } from '../dominio/formato';
import type { SituacaoItem } from '../dominio/linhaDoTempo';

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  atracado: 'Atracado',
  na_barra: 'Na barra',
  esperado: 'Esperado',
};

export const ROTULO_SITUACAO_ITEM: Record<SituacaoItem, string> = {
  atracado: 'Atracado',
  programado: 'Atracação programada',
  manutencao: 'Manutenção',
  indisponivel: 'Indisponível',
};

export const ROTULO_STATUS_BERCO: Record<StatusBerco, string> = {
  disponivel: 'Livre',
  atracado: 'Ocupado',
  manutencao: 'Manutenção',
  indisponivel: 'Indisponível',
};

export const ICONE_STATUS_BERCO: Record<StatusBerco, string> = {
  disponivel: '○',
  atracado: '●',
  manutencao: '▲',
  indisponivel: '✕',
};

export function resumirCargas(cargas: readonly Carga[]): string {
  if (cargas.length === 0) {
    return SEM_VALOR;
  }
  return cargas
    .map((carga) => {
      const quantidade =
        carga.quantidade === null ? '' : ` (${formatarNumero(carga.quantidade)} ${carga.unidade ?? ''})`.replace(' )', ')');
      return `${carga.mercadoria ?? 'sem mercadoria'}${quantidade}`;
    })
    .join('; ');
}

export type Sentido = 'embarque' | 'desembarque';

export const ROTULO_SENTIDO: Record<Sentido, string> = {
  embarque: 'Embarque',
  desembarque: 'Desembarque',
};

export const TOM_SENTIDO: Record<Sentido, TomEtiqueta> = {
  embarque: 'verde-agua',
  desembarque: 'pessego',
};

export function listarSentidos(cargas: readonly Carga[]): Sentido[] {
  const sentidos: Sentido[] = [];
  if (cargas.some((carga) => carga.operacao === 'embarque')) {
    sentidos.push('embarque');
  }
  if (cargas.some((carga) => carga.operacao === 'desembarque')) {
    sentidos.push('desembarque');
  }
  return sentidos;
}

export const TOM_SITUACAO: Record<Situacao, TomEtiqueta> = {
  atracado: 'azul',
  na_barra: 'amarelo',
  esperado: 'roxo',
};

export const TOM_SITUACAO_ITEM: Record<SituacaoItem, TomEtiqueta> = {
  atracado: 'azul',
  programado: 'roxo',
  manutencao: 'amarelo',
  indisponivel: 'cinza',
};

export const TOM_STATUS_BERCO: Record<StatusBerco, TomEtiqueta> = {
  disponivel: 'verde',
  atracado: 'azul',
  manutencao: 'amarelo',
  indisponivel: 'cinza',
};
