import type { DadosAgora, TipoAgenda } from '../dados/tipos';

export interface ItemGantt {
  berco: string;
  tipo: TipoAgenda;
  descricao: string | null;
  inicio: string;
  fim: string;
  progresso: number | null;
}

function inicioMs(item: ItemGantt): number {
  return Date.parse(item.inicio);
}

export function montarItensGantt(agora: DadosAgora): ItemGantt[] {
  const itens: ItemGantt[] = [];
  const atracadosPorBerco = new Set<string>();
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
      tipo: 'atracacao',
      descricao: navio.navio,
      inicio: navio.atracou_em,
      fim: navio.saida_prevista,
      progresso: navio.progresso_pct,
    });
  }
  for (const evento of agora.agenda_bercos) {
    if (evento.tipo === 'atracacao' && atracadosPorBerco.has(`${evento.berco}|${evento.descricao ?? ''}`)) {
      continue;
    }
    itens.push({
      berco: evento.berco,
      tipo: evento.tipo,
      descricao: evento.descricao,
      inicio: evento.inicio,
      fim: evento.fim,
      progresso: null,
    });
  }
  return itens.sort(
    (a, b) => a.berco.localeCompare(b.berco, 'pt-BR', { numeric: true }) || inicioMs(a) - inicioMs(b),
  );
}
