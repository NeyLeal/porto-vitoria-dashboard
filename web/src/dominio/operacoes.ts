import type { Operacao, SituacaoOperacao, TipoOperacao } from '../dados/tipos';

export interface Filtros {
  operador: string | null;
  terminal: string | null;
  tipo: TipoOperacao | null;
  situacao: SituacaoOperacao | null;
}

export const FILTROS_INICIAIS: Filtros = { operador: null, terminal: null, tipo: null, situacao: null };

export interface GrupoNavio {
  chave: string;
  navio: string;
  operacoes: Operacao[];
}

export function filtrarOperacoes(operacoes: readonly Operacao[], filtros: Filtros): Operacao[] {
  return operacoes.filter(
    (operacao) =>
      (filtros.operador === null || operacao.operador === filtros.operador) &&
      (filtros.terminal === null || operacao.terminal === filtros.terminal) &&
      (filtros.tipo === null || operacao.tipo === filtros.tipo) &&
      (filtros.situacao === null || operacao.situacao === filtros.situacao),
  );
}

export function agruparPorNavio(operacoes: readonly Operacao[]): GrupoNavio[] {
  const grupos = new Map<string, GrupoNavio>();
  for (const operacao of operacoes) {
    const existente = grupos.get(operacao.navio);
    if (existente === undefined) {
      grupos.set(operacao.navio, { chave: operacao.navio, navio: operacao.navio, operacoes: [operacao] });
    } else {
      existente.operacoes.push(operacao);
    }
  }
  return [...grupos.values()];
}

export function listarTerminais(operacoes: readonly Operacao[]): string[] {
  const terminais = new Set<string>();
  for (const operacao of operacoes) {
    if (operacao.terminal !== null) {
      terminais.add(operacao.terminal);
    }
  }
  return [...terminais].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function listarOperadores(operacoes: readonly Operacao[]): string[] {
  const operadores = new Set<string>();
  for (const operacao of operacoes) {
    if (operacao.operador !== null && operacao.operador !== '') {
      operadores.add(operacao.operador);
    }
  }
  return [...operadores].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
