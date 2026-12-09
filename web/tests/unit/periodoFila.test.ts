import { afterEach, describe, expect, it, vi } from 'vitest';
import { gravarPeriodoFila, lerPeriodoFila } from '../../src/dados/preferencias';
import { validarAgora } from '../../src/dados/validar';
import type { Navio } from '../../src/dados/tipos';
import {
  chegadasNoPeriodo,
  horizonteDasPrevisoes,
  periodoAlemDoHorizonte,
} from '../../src/dominio/fila';
import {
  diasDoPeriodoFila,
  PERIODO_FILA_PADRAO,
  PERIODOS_FILA,
  periodoFilaValido,
  textosDoPeriodoFila,
} from '../../src/dominio/periodoFila';
import { filtrarNavios } from '../../src/dominio/filtros';
import { AGORA_MS, criarAgoraComHorizontes } from '../fixtures/dados';

const DIA_MS = 24 * 60 * 60 * 1000;
const navios = validarAgora(criarAgoraComHorizontes()).navios;
const modelo = navios.find((navio) => navio.situacao === 'esperado') as Navio;

function esperado(eta: string | null, extra: Partial<Navio> = {}): Navio {
  return { ...modelo, eta, ...extra };
}

function nomes(lista: readonly Navio[]): (string | null)[] {
  return lista.map((navio) => navio.navio);
}

describe('opções do período da Fila', () => {
  it('oferece 7, 15, 30, 60 dias e tudo, com 30 como padrão', () => {
    expect(PERIODOS_FILA.map((periodo) => periodo.rotulo)).toEqual([
      'Próximos 7 dias',
      'Próximos 15 dias',
      'Próximos 30 dias',
      'Próximos 60 dias',
      'Tudo o que houver',
    ]);
    expect(PERIODO_FILA_PADRAO).toBe('30');
  });

  it('valida o valor contra a lista e volta ao padrão quando é inválido', () => {
    expect(periodoFilaValido('15')).toBe('15');
    expect(periodoFilaValido('todo')).toBe('todo');
    for (const invalido of ['', '45', 'abc', null, undefined, 7, '<img>', '30 ']) {
      expect(periodoFilaValido(invalido)).toBe(PERIODO_FILA_PADRAO);
    }
  });

  it('converte o período em dias e o "Tudo" em sem limite', () => {
    expect(diasDoPeriodoFila('60')).toBe(60);
    expect(diasDoPeriodoFila('todo')).toBeNull();
  });

  it('usa o período escolhido nos textos e um texto próprio para "Tudo"', () => {
    expect(textosDoPeriodoFila('30')).toEqual({
      titulo: 'Chegadas previstas nos próximos 30 dias',
      legenda: 'Navios esperados nos próximos 30 dias',
      vazia: 'Nenhuma chegada prevista para os próximos 30 dias.',
    });
    expect(textosDoPeriodoFila('todo').titulo).toBe('Todas as chegadas previstas');
    expect(textosDoPeriodoFila('todo').vazia).toBe('Nenhuma chegada prevista.');
  });
});

describe('chegadas por período', () => {
  it('filtra cada período e ordena pela chegada', () => {
    expect(nomes(chegadasNoPeriodo(navios, AGORA_MS, '7'))).toEqual(['ARTEMIS', 'NORDIC']);
    expect(nomes(chegadasNoPeriodo(navios, AGORA_MS, '15'))).toEqual(['ARTEMIS', 'NORDIC', 'TARDIO']);
    expect(nomes(chegadasNoPeriodo(navios, AGORA_MS, '30'))).toEqual(['ARTEMIS', 'NORDIC', 'TARDIO', 'CHEGADA VINTE DIAS']);
    expect(nomes(chegadasNoPeriodo(navios, AGORA_MS, '60'))).toEqual([
      'ARTEMIS',
      'NORDIC',
      'TARDIO',
      'CHEGADA VINTE DIAS',
      'CHEGADA QUARENTA E CINCO DIAS',
    ]);
    expect(chegadasNoPeriodo(navios, AGORA_MS, 'todo')).toHaveLength(6);
  });

  it('inclui a chegada exatamente agora e exatamente no limite, e exclui um milissegundo além', () => {
    const limite = new Date(AGORA_MS + 7 * DIA_MS).toISOString();
    const alemDoLimite = new Date(AGORA_MS + 7 * DIA_MS + 1).toISOString();
    const agoraExato = new Date(AGORA_MS).toISOString();
    const antes = new Date(AGORA_MS - 1).toISOString();
    const lista = [
      esperado(limite, { navio: 'LIMITE' }),
      esperado(alemDoLimite, { navio: 'ALEM' }),
      esperado(agoraExato, { navio: 'AGORA' }),
      esperado(antes, { navio: 'ANTES' }),
    ];
    expect(nomes(chegadasNoPeriodo(lista, AGORA_MS, '7'))).toEqual(['AGORA', 'LIMITE']);
  });

  it('deixa de fora eta nula, passada ou inválida e navios que não são esperados', () => {
    const lista = [
      esperado(null, { navio: 'SEM ETA' }),
      esperado('2026-12-01T10:00:00-03:00', { navio: 'PASSADA' }),
      esperado('lixo', { navio: 'INVALIDA' }),
      esperado('2026-12-10T10:00:00-03:00', { navio: 'NA BARRA', situacao: 'na_barra' }),
      esperado('2026-12-10T10:00:00-03:00', { navio: 'VALIDA' }),
    ];
    for (const periodo of ['7', '30', 'todo'] as const) {
      expect(nomes(chegadasNoPeriodo(lista, AGORA_MS, periodo))).toEqual(['VALIDA']);
    }
  });

  it('"Tudo" não tem limite superior', () => {
    const lista = [esperado('2040-01-01T00:00:00-03:00', { navio: 'MUITO LONGE' })];
    expect(nomes(chegadasNoPeriodo(lista, AGORA_MS, 'todo'))).toEqual(['MUITO LONGE']);
    expect(chegadasNoPeriodo(lista, AGORA_MS, '60')).toEqual([]);
  });
});

describe('horizonte das previsões', () => {
  it('usa a maior eta de todos os esperados, com dias inteiros até ela', () => {
    expect(horizonteDasPrevisoes(navios, AGORA_MS)).toMatchObject({ dia: '09/03', dias: 90 });
    expect(horizonteDasPrevisoes([esperado('2026-12-10T13:59:00-03:00')], AGORA_MS)).toMatchObject({ dia: '10/12', dias: 0 });
    expect(horizonteDasPrevisoes([esperado('2026-12-10T14:00:00-03:00')], AGORA_MS)).toMatchObject({ dia: '10/12', dias: 1 });
  });

  it('usa o dia de São Paulo perto da meia-noite', () => {
    expect(horizonteDasPrevisoes([esperado('2026-12-20T23:59:00-03:00')], AGORA_MS)?.dia).toBe('20/12');
    expect(horizonteDasPrevisoes([esperado('2026-12-21T00:01:00-03:00')], AGORA_MS)?.dia).toBe('21/12');
    expect(horizonteDasPrevisoes([esperado('2026-12-21T02:30:00Z')], AGORA_MS)?.dia).toBe('20/12');
    expect(horizonteDasPrevisoes([esperado('2026-12-21T03:00:00Z')], AGORA_MS)?.dia).toBe('21/12');
  });

  it('não existe sem esperados com eta', () => {
    expect(horizonteDasPrevisoes([], AGORA_MS)).toBeNull();
    expect(horizonteDasPrevisoes([esperado(null)], AGORA_MS)).toBeNull();
    expect(horizonteDasPrevisoes([esperado('2026-12-01T10:00:00-03:00')], AGORA_MS)).toBeNull();
  });

  it('ignora os filtros: calcula sobre a lista recebida inteira', () => {
    const filtrados = filtrarNavios(navios, { terminal: 'Vitória', carga: null, sentido: null, empresa: null });
    expect(horizonteDasPrevisoes(filtrados, AGORA_MS)?.dia).toBe('10/12');
    expect(horizonteDasPrevisoes(navios, AGORA_MS)?.dia).toBe('09/03');
  });

  it('diz quando o período escolhido passa do horizonte', () => {
    const horizonte = horizonteDasPrevisoes(navios, AGORA_MS);
    expect(horizonte).not.toBeNull();
    if (horizonte === null) {
      return;
    }
    expect(periodoAlemDoHorizonte('60', horizonte, AGORA_MS)).toBe(false);
    expect(periodoAlemDoHorizonte('todo', horizonte, AGORA_MS)).toBe(false);
    const curto = horizonteDasPrevisoes([esperado('2026-12-12T10:00:00-03:00')], AGORA_MS);
    expect(curto).not.toBeNull();
    if (curto !== null) {
      expect(periodoAlemDoHorizonte('7', curto, AGORA_MS)).toBe(true);
      expect(periodoAlemDoHorizonte('todo', curto, AGORA_MS)).toBe(false);
    }
  });
});

describe('terminal e empresa na Fila', () => {
  const sem = { carga: null, sentido: null };

  it('filtra por terminal, por empresa e pelos dois juntos', () => {
    const lista = [
      esperado('2026-12-10T10:00:00-03:00', { navio: 'A', terminal: 'TVV', agencia: 'MSC', operador: null }),
      esperado('2026-12-10T11:00:00-03:00', { navio: 'B', terminal: 'Capuaba', agencia: 'MSC', operador: null }),
      esperado('2026-12-10T12:00:00-03:00', { navio: 'C', terminal: 'TVV', agencia: 'OUTRA', operador: null }),
    ];
    expect(nomes(filtrarNavios(lista, { ...sem, terminal: 'TVV', empresa: null }))).toEqual(['A', 'C']);
    expect(nomes(filtrarNavios(lista, { ...sem, terminal: null, empresa: 'msc' }))).toEqual(['A', 'B']);
    expect(nomes(filtrarNavios(lista, { ...sem, terminal: 'TVV', empresa: 'msc' }))).toEqual(['A']);
  });

  it('combina terminal com período', () => {
    const doTerminal = filtrarNavios(navios, { ...sem, terminal: 'Capuaba', empresa: null });
    expect(nomes(chegadasNoPeriodo(doTerminal, AGORA_MS, '7'))).toEqual(['NORDIC']);
    expect(nomes(chegadasNoPeriodo(doTerminal, AGORA_MS, '30'))).toEqual(['NORDIC', 'TARDIO', 'CHEGADA VINTE DIAS']);
  });
});

describe('persistência do período', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('grava e lê a escolha', () => {
    gravarPeriodoFila('15');
    expect(lerPeriodoFila()).toBe('15');
    gravarPeriodoFila('todo');
    expect(lerPeriodoFila()).toBe('todo');
  });

  it('volta ao padrão quando não há valor ou o valor é inválido', () => {
    expect(lerPeriodoFila()).toBe(PERIODO_FILA_PADRAO);
    window.localStorage.setItem('painel.fila.periodo', '999');
    expect(lerPeriodoFila()).toBe(PERIODO_FILA_PADRAO);
    window.localStorage.setItem('painel.fila.periodo', '<script>');
    expect(lerPeriodoFila()).toBe(PERIODO_FILA_PADRAO);
  });

  it('não quebra quando o armazenamento não está disponível', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(lerPeriodoFila()).toBe(PERIODO_FILA_PADRAO);
    expect(() => {
      gravarPeriodoFila('7');
    }).not.toThrow();
  });
});
