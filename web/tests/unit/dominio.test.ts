import { describe, expect, it } from 'vitest';
import { validarAgora } from '../../src/dados/validar';
import { descreverTempoRelativo, instanteVerificado, minutosDesde } from '../../src/dominio/atualizacao';
import {
  formatarDataHora,
  formatarDiaMes,
  formatarHora,
  formatarPorcentagem,
  formatarPorcentagemPorExtenso,
  SEM_VALOR,
} from '../../src/dominio/formato';
import { agruparPorNavio, FILTROS_INICIAIS, filtrarOperacoes, listarOperadores, listarTerminais } from '../../src/dominio/operacoes';
import {
  formatarToneladas,
  formatarUnidades,
  limitarBarra,
  semPrevisao,
  textoFaltam,
  textoRealizado,
  totalizarPoroes,
  ultimosDiasProducao,
} from '../../src/dominio/quantidades';
import { normalizarTexto } from '../../src/dominio/texto';
import { AGORA_MS, criarAgora, LIDO_EM_ISO, VERIFICADO_ISO } from '../fixtures/dados';

const agora = validarAgora(criarAgora());

function operacaoDe(navio: string, indice = 0) {
  const achadas = agora.operacoes.filter((operacao) => operacao.navio === navio);
  const operacao = achadas[indice];
  if (operacao === undefined) {
    throw new Error('operação de teste ausente');
  }
  return operacao;
}

describe('formato', () => {
  it('mostra data e hora no horário de Brasília', () => {
    expect(formatarDataHora('2026-12-09T16:30:00Z')).toBe('09/12/2026 13:30');
    expect(formatarDataHora('2026-12-09T13:30:00-03:00')).toBe('09/12/2026 13:30');
    expect(formatarDataHora(null)).toBe(SEM_VALOR);
    expect(formatarDataHora('lixo')).toBe(SEM_VALOR);
  });

  it('mostra só a hora no horário de Brasília', () => {
    expect(formatarHora('2026-12-09T16:30:00Z')).toBe('13:30');
    expect(formatarHora('2026-12-09T00:05:00-03:00')).toBe('00:05');
    expect(formatarHora(null)).toBe(SEM_VALOR);
    expect(formatarHora('lixo')).toBe(SEM_VALOR);
  });

  it('formata porcentagens com vírgula e por extenso', () => {
    expect(formatarPorcentagem(40)).toBe('40%');
    expect(formatarPorcentagem(98.91)).toBe('98,9%');
    expect(formatarPorcentagemPorExtenso(98.91)).toContain('por cento');
  });

  it('formata dia e mês da produção', () => {
    expect(formatarDiaMes('2026-12-10')).toBe('10/12');
  });
});

describe('quantidades', () => {
  it('converte kg em toneladas com uma casa decimal e vírgula', () => {
    expect(formatarToneladas(288000)).toBe('288,0');
    expect(formatarToneladas(9500545)).toBe('9.500,5');
    expect(formatarToneladas(9605028)).toBe('9.605,0');
    expect(formatarToneladas(104483)).toBe('104,5');
    expect(formatarToneladas(0)).toBe('0,0');
    expect(formatarToneladas(49)).toBe('0,0');
    expect(formatarToneladas(50)).toBe('0,1');
  });

  it('formata unidades com separador de milhar', () => {
    expect(formatarUnidades(15400)).toBe('15.400');
    expect(formatarUnidades(0)).toBe('0');
    expect(formatarUnidades(4278)).toBe('4.278');
  });

  it('monta o texto de realizado e de faltam do exemplo do contrato', () => {
    const ethra = operacaoDe('ETHRA GOLD');
    expect(textoRealizado(ethra)).toBe('4.278 de 4.310 un · 9.500,5 de 9.605,0 t');
    expect(textoFaltam(ethra)).toBe('faltam 32 un · 104,5 t');
  });

  it('mostra 288 t e 15.400 un', () => {
    expect(textoRealizado(operacaoDe('GREEN KOTKA', 0))).toBe('400 de 1.000 un · 115,2 de 288,0 t');
    expect(textoRealizado(operacaoDe('GREEN KOTKA', 1))).toBe('15.400 de 15.400 un · 154.000,0 de 154.000,0 t');
    expect(textoFaltam(operacaoDe('GREEN KOTKA', 1))).toBe('faltam 0 un · 0,0 t');
  });

  it('trata previsto zero como sem previsão', () => {
    const encerrada = operacaoDe('NORDIC SEA');
    expect(semPrevisao(encerrada)).toBe(true);
    expect(textoRealizado(encerrada)).toBe('12 un · 24,0 t');
    expect(semPrevisao(operacaoDe('ETHRA GOLD'))).toBe(false);
  });

  it('não mostra faltam negativo', () => {
    const ethra = { ...operacaoDe('ETHRA GOLD'), saldo: { unidades: -5, kg: -2000 } };
    expect(textoFaltam(ethra)).toBe('faltam 0 un · 0,0 t');
  });

  it('limita a barra entre 0 e 100', () => {
    expect(limitarBarra(140)).toBe(100);
    expect(limitarBarra(-3)).toBe(0);
    expect(limitarBarra(40)).toBe(40);
  });

  it('soma os porões e calcula o percentual do total', () => {
    const total = totalizarPoroes(operacaoDe('ETHRA GOLD').poroes);
    expect(total.planejado_kg).toBe(9605028);
    expect(total.conferido_kg).toBe(9500545);
    expect(total.saldo_kg).toBe(104483);
    expect(total.percentual).toBeCloseTo(98.91, 1);
    expect(totalizarPoroes([]).percentual).toBe(0);
  });

  it('pega os últimos 3 dias distintos, do mais novo ao mais antigo, e soma por turno', () => {
    const dias = ultimosDiasProducao(operacaoDe('ETHRA GOLD').producao);
    expect(dias.map((dia) => dia.data)).toEqual(['2026-12-10', '2026-12-09', '2026-12-08']);
    const turno13 = dias[0]?.turnos['13h'];
    expect(turno13?.unidades).toBe(73);
    expect(turno13?.kg).toBe(112818);
    expect(turno13?.semProducao).toBe(false);
    expect(dias[0]?.turnos['07h']?.unidades).toBe(40);
    expect(dias[0]?.turnos['01h']).toBeUndefined();
  });

  it('soma porões no mesmo turno e marca turno sem produção quando tudo é nulo', () => {
    const dias = ultimosDiasProducao([
      { data: '2026-12-10', periodo: '13h', porao: '1', unidades: 10, kg: 1000 },
      { data: '2026-12-10', periodo: '13h', porao: '2', unidades: 5, kg: 500 },
      { data: '2026-12-10', periodo: '19h', porao: '1', unidades: null, kg: null },
    ]);
    expect(dias[0]?.turnos['13h']).toMatchObject({ unidades: 15, kg: 1500, semProducao: false });
    expect(dias[0]?.turnos['13h']?.porPorao).toHaveLength(2);
    expect(dias[0]?.turnos['19h']?.semProducao).toBe(true);
  });

  it('devolve lista vazia sem produção', () => {
    expect(ultimosDiasProducao([])).toEqual([]);
  });
});

describe('operacoes', () => {
  it('agrupa por navio mantendo a posição da primeira operação', () => {
    const grupos = agruparPorNavio(agora.operacoes);
    expect(grupos.map((grupo) => grupo.navio)).toEqual(['ETHRA GOLD', 'GREEN KOTKA', 'MAR DO SUL', 'ARTEMIS', 'NORDIC SEA']);
    expect(grupos[1]?.operacoes.map((operacao) => operacao.tipo)).toEqual(['volume', 'conteiner']);
  });

  it('mantém a ordem da API quando as operações de um navio não são vizinhas', () => {
    const [a, b, c] = agora.operacoes;
    if (a === undefined || b === undefined || c === undefined) {
      throw new Error('fixture incompleta');
    }
    const grupos = agruparPorNavio([a, { ...b, navio: 'OUTRO' }, { ...c, navio: a.navio }]);
    expect(grupos.map((grupo) => grupo.navio)).toEqual([a.navio, 'OUTRO']);
    expect(grupos[0]?.operacoes).toHaveLength(2);
  });

  it('filtra por terminal, tipo e situação, também combinados', () => {
    const operacoes = agora.operacoes;
    expect(filtrarOperacoes(operacoes, FILTROS_INICIAIS)).toHaveLength(6);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, terminal: 'Praia Mole' })).toHaveLength(2);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, tipo: 'conteiner' })).toHaveLength(1);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, situacao: 'aguardando' })).toHaveLength(1);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, terminal: 'Praia Mole', tipo: 'veiculo', situacao: 'em_operacao' })).toHaveLength(1);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, terminal: 'TVV', tipo: 'volume' })).toHaveLength(0);
  });

  it('filtra por operador com igualdade exata, sozinho e combinado', () => {
    const operacoes = agora.operacoes;
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, operador: 'MULTILIFT' })).toHaveLength(3);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, operador: 'PORTMAC' })).toHaveLength(1);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, operador: 'portmac' })).toHaveLength(0);
    const combinado = { ...FILTROS_INICIAIS, operador: 'MULTILIFT', terminal: 'Capuaba', situacao: 'aguardando' } as const;
    expect(filtrarOperacoes(operacoes, combinado)).toHaveLength(1);
    expect(filtrarOperacoes(operacoes, { ...FILTROS_INICIAIS, operador: 'MULTILIFT', terminal: 'Praia Mole' })).toHaveLength(0);
  });

  it('esconde operação sem operador quando há operador escolhido', () => {
    const [primeira] = agora.operacoes;
    if (primeira === undefined) {
      throw new Error('fixture incompleta');
    }
    const semOperador = { ...primeira, operador: null };
    expect(filtrarOperacoes([semOperador], { ...FILTROS_INICIAIS, operador: 'MULTILIFT' })).toHaveLength(0);
    expect(filtrarOperacoes([semOperador], FILTROS_INICIAIS)).toHaveLength(1);
  });

  it('lista operadores distintos, em ordem, sem nulo e sem vazio', () => {
    expect(listarOperadores(agora.operacoes)).toEqual(['CAR LOGISTICA', 'MULTILIFT', 'PORTMAC', 'TVV']);
    const [primeira] = agora.operacoes;
    if (primeira === undefined) {
      throw new Error('fixture incompleta');
    }
    const lista = listarOperadores([
      { ...primeira, operador: null },
      { ...primeira, operador: '' },
      { ...primeira, operador: 'Álamo' },
      { ...primeira, operador: 'Zeta' },
      { ...primeira, operador: 'Álamo' },
      { ...primeira, operador: 'Beta' },
    ]);
    expect(lista).toEqual(['Álamo', 'Beta', 'Zeta']);
  });

  it('lista terminais em ordem e sem repetição', () => {
    expect(listarTerminais(agora.operacoes)).toEqual(['Capuaba', 'Praia Mole', 'TVV', 'Vitória']);
  });
});

describe('texto', () => {
  it('normaliza acentos, caixa e espaços', () => {
    expect(normalizarTexto('  MULTILIFT   Operador Portuário ')).toBe('multilift operador portuario');
    expect(normalizarTexto('Ação')).toBe('acao');
  });
});

describe('atualizacao', () => {
  it('usa a verificação quando existe e a leitura quando não existe', () => {
    expect(instanteVerificado(agora)).toBe(VERIFICADO_ISO);
    expect(instanteVerificado({ ...agora, verificado_em: null })).toBe(LIDO_EM_ISO);
  });

  it('conta minutos inteiros e ignora datas inválidas', () => {
    expect(minutosDesde('2026-12-10T20:35:00-03:00', AGORA_MS)).toBe(10);
    expect(minutosDesde('2026-12-10T20:35:30-03:00', AGORA_MS)).toBe(9);
    expect(minutosDesde('2026-12-10T21:00:00-03:00', AGORA_MS)).toBe(0);
    expect(minutosDesde('x', AGORA_MS)).toBeNull();
    expect(minutosDesde(null, AGORA_MS)).toBeNull();
  });

  it('descreve o tempo relativo em português', () => {
    expect(descreverTempoRelativo(0)).toBe('agora há pouco');
    expect(descreverTempoRelativo(10)).toBe('há 10 min');
    expect(descreverTempoRelativo(60)).toBe('há 1 h');
    expect(descreverTempoRelativo(135)).toBe('há 2 h 15 min');
    expect(descreverTempoRelativo(24 * 60)).toBe('há 1 dia');
    expect(descreverTempoRelativo(3 * 24 * 60)).toBe('há 3 dias');
  });
});
