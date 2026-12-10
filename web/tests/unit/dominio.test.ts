import { describe, expect, it } from 'vitest';
import { validarAgora } from '../../src/dados/validar';
import { coletaAtrasada, descreverTempoRelativo, instanteVerificado, minutosDesde } from '../../src/dominio/atualizacao';
import { chegadasNoPeriodo, horasDeEspera, naBarraComEspera } from '../../src/dominio/fila';
import { PERIODO_FILA_PADRAO } from '../../src/dominio/periodoFila';
import { filtrarNavios, opcoesDeFiltro } from '../../src/dominio/filtros';
import { formatarDataHora, formatarHora, formatarHoras, formatarNumero, formatarPorcentagem, SEM_VALOR } from '../../src/dominio/formato';
import { diaSaoPaulo } from '../../src/dominio/periodo';
import { normalizarTexto } from '../../src/dominio/texto';
import { AGORA_MS, criarAgora, criarAgoraComVerificacao } from '../fixtures/dados';

const agora = validarAgora(criarAgora());
const SEM_FILTRO = { terminal: null, carga: null, sentido: null, empresa: null };

describe('periodo', () => {
  it('converte instantes para o dia de São Paulo', () => {
    expect(diaSaoPaulo(Date.parse('2026-12-10T01:30:00Z'))).toBe('2026-12-09');
    expect(diaSaoPaulo(Date.parse('2026-12-10T03:00:00Z'))).toBe('2026-12-10');
  });
});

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

  it('formata números, horas, porcentagens e dias', () => {
    expect(formatarNumero(1234.5)).toBe('1.234,5');
    expect(formatarNumero(null)).toBe(SEM_VALOR);
    expect(formatarHoras(3.5)).toBe('3,5 h');
    expect(formatarHoras(null)).toBe(SEM_VALOR);
    expect(formatarPorcentagem(40)).toBe('40%');
    expect(formatarPorcentagem(null)).toBe(SEM_VALOR);
  });
});

describe('texto', () => {
  it('normaliza acentos, caixa e espaços', () => {
    expect(normalizarTexto('  MULTILIFT   Operador Portuário ')).toBe('multilift operador portuario');
    expect(normalizarTexto('Ação')).toBe('acao');
  });
});

describe('atualizacao', () => {
  it('usa a verificação quando existe e a coleta quando não existe', () => {
    expect(instanteVerificado(agora)).toBe('2026-12-09T13:30:00-03:00');
    const comVerificacao = validarAgora(criarAgoraComVerificacao());
    expect(instanteVerificado(comVerificacao)).toBe('2026-12-09T13:50:00-03:00');
  });

  it('conta minutos inteiros e ignora datas inválidas', () => {
    expect(minutosDesde('2026-12-09T13:50:00-03:00', AGORA_MS)).toBe(10);
    expect(minutosDesde('2026-12-09T13:50:30-03:00', AGORA_MS)).toBe(9);
    expect(minutosDesde('2026-12-09T15:00:00-03:00', AGORA_MS)).toBe(0);
    expect(minutosDesde('x', AGORA_MS)).toBeNull();
    expect(minutosDesde(null, AGORA_MS)).toBeNull();
  });

  it('marca atraso só acima de 60 minutos', () => {
    expect(coletaAtrasada(60)).toBe(false);
    expect(coletaAtrasada(61)).toBe(true);
    expect(coletaAtrasada(null)).toBe(false);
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

describe('fila', () => {
  it('calcula horas de espera e ignora datas futuras ou inválidas', () => {
    expect(horasDeEspera('2026-12-09T08:00:00-03:00', AGORA_MS)).toBe(6);
    expect(horasDeEspera('2026-12-09T15:00:00-03:00', AGORA_MS)).toBeNull();
    expect(horasDeEspera('x', AGORA_MS)).toBeNull();
    expect(horasDeEspera(null, AGORA_MS)).toBeNull();
  });

  it('ordena a barra pela maior espera', () => {
    const fila = naBarraComEspera(agora.navios, AGORA_MS);
    expect(fila.map((item) => item.navio.navio)).toEqual(['ATLANTIC STAR', 'GRAN VIA']);
    expect(fila[0]?.horasEspera).toBe(24);
  });

  it('lista as chegadas do período padrão em ordem', () => {
    expect(chegadasNoPeriodo(agora.navios, AGORA_MS, PERIODO_FILA_PADRAO).map((navio) => navio.navio)).toEqual([
      'ARTEMIS',
      'NORDIC',
      'TARDIO',
    ]);
  });
});

describe('filtros', () => {
  it('filtra navios por terminal, carga e sentido, também combinados', () => {
    expect(filtrarNavios(agora.navios, SEM_FILTRO)).toHaveLength(7);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, terminal: 'TVV' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, carga: 'Café' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, sentido: 'embarque' })).toHaveLength(4);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, terminal: 'TVV', carga: 'Celulose', sentido: 'embarque' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, terminal: 'Vitória', carga: 'Celulose' })).toHaveLength(0);
  });

  it('filtra navios por empresa sem diferenciar acento nem caixa e por trecho do nome', () => {
    const nomes = (empresa: string | null): (string | null)[] =>
      filtrarNavios(agora.navios, { ...SEM_FILTRO, empresa }).map((navio) => navio.navio);
    expect(nomes('multilift')).toEqual(['MACAE', 'ATLANTIC STAR']);
    expect(nomes('MULTILIFT LOGISTICA')).toEqual(['ATLANTIC STAR']);
    expect(nomes('  multilift   operador portuario ')).toEqual(['MACAE']);
    expect(nomes('msc')).toEqual(['MACAE']);
    expect(nomes('')).toHaveLength(7);
    expect(nomes(null)).toHaveLength(7);
    expect(nomes('inexistente')).toEqual([]);
  });

  it('trata caracteres especiais da busca como texto, sem erro', () => {
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, empresa: '(' })).toEqual([]);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, empresa: '.*' })).toEqual([]);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, empresa: '<img onerror=x>' })).toEqual([]);
  });

  it('monta opções ordenadas e sem repetição, com as empresas', () => {
    const opcoes = opcoesDeFiltro(agora.navios);
    expect(opcoes.terminais).toEqual(['Capuaba', 'TVV', 'Vitória']);
    expect(opcoes.cargas).toContain('Celulose');
    expect(opcoes.sentidos).toEqual(['desembarque', 'embarque']);
    expect(opcoes.empresas).toEqual([
      'AGENCIA EXEMPLO',
      'MSC DO BRASIL LTDA',
      'MULTILIFT LOGÍSTICA LTDA',
      'MULTILIFT OPERADOR PORTUÁRIO LTDA',
      'OPERADOR EXEMPLO',
    ]);
  });
});
