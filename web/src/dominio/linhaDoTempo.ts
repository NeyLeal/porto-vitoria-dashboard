import type { DadosAgora, Movimentacao, Navio, TipoAgenda } from '../dados/tipos';
import { filtrarPorEmpresa } from './filtros';

export type SituacaoItem = 'atracado' | 'programado' | 'manutencao' | 'indisponivel';

export interface ItemLinhaDoTempo {
  berco: string;
  situacao: SituacaoItem;
  navio: string | null;
  agencia: string | null;
  operador: string | null;
  inicio: string;
  fim: string;
  progresso: number | null;
  movimentacao: Movimentacao | null;
}

const SITUACAO_DA_AGENDA: Record<TipoAgenda, SituacaoItem> = {
  atracacao: 'programado',
  manutencao: 'manutencao',
  indisponivel: 'indisponivel',
};

function inicioMs(item: ItemLinhaDoTempo): number {
  return Date.parse(item.inicio);
}

export function montarLinhaDoTempo(agora: DadosAgora): ItemLinhaDoTempo[] {
  const itens: ItemLinhaDoTempo[] = [];
  const atracadosPorBerco = new Set<string>();
  const porNome = new Map<string, Navio>();
  for (const navio of agora.navios) {
    if (navio.navio !== null && !porNome.has(navio.navio)) {
      porNome.set(navio.navio, navio);
    }
  }
  for (const navio of agora.navios) {
    if (
      navio.situacao !== 'atracado' ||
      navio.berco === null ||
      navio.atracou_em === null ||
      navio.saida_prevista === null ||
      Date.parse(navio.saida_prevista) <= Date.parse(navio.atracou_em)
    ) {
      continue;
    }
    atracadosPorBerco.add(`${navio.berco}|${navio.navio ?? ''}`);
    itens.push({
      berco: navio.berco,
      situacao: 'atracado',
      navio: navio.navio,
      agencia: navio.agencia,
      operador: navio.operador,
      inicio: navio.atracou_em,
      fim: navio.saida_prevista,
      progresso: navio.progresso_pct,
      movimentacao: navio.movimentacao ?? null,
    });
  }
  for (const evento of agora.agenda_bercos) {
    if (evento.tipo === 'atracacao' && atracadosPorBerco.has(`${evento.berco}|${evento.descricao ?? ''}`)) {
      continue;
    }
    const origem = evento.tipo === 'atracacao' && evento.descricao !== null ? porNome.get(evento.descricao) : undefined;
    itens.push({
      berco: evento.berco,
      situacao: SITUACAO_DA_AGENDA[evento.tipo],
      navio: evento.descricao,
      agencia: origem?.agencia ?? null,
      operador: origem?.operador ?? null,
      inicio: evento.inicio,
      fim: evento.fim,
      progresso: null,
      movimentacao: null,
    });
  }
  return itens.sort(
    (a, b) => a.berco.localeCompare(b.berco, 'pt-BR', { numeric: true }) || inicioMs(a) - inicioMs(b),
  );
}

export function linhaDoTempoDaEmpresa(agora: DadosAgora, empresa: string | null): ItemLinhaDoTempo[] {
  return filtrarPorEmpresa(montarLinhaDoTempo(agora), empresa);
}
