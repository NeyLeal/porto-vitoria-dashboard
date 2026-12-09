import { describe, expect, it } from 'vitest';
import { validarAgora, validarDiario, validarVisitas } from '../../src/dados/validar';
import { coletaAtrasada, descreverTempoRelativo, instanteVerificado, minutosDesde } from '../../src/dominio/atualizacao';
import { chegadasNoPeriodo, horasDeEspera, naBarraComEspera } from '../../src/dominio/fila';
import { PERIODO_FILA_PADRAO } from '../../src/dominio/periodoFila';
import {
  cargasCorrespondentes,
  filtrarNavios,
  filtrarPorEmpresa,
  filtrarVisitas,
  opcoesDeFiltro,
  temFiltroDeCategoria,
} from '../../src/dominio/filtros';
import { formatarDataHora, formatarDiaCompleto, formatarHora, formatarHoras, formatarNumero, formatarPorcentagem, SEM_VALOR } from '../../src/dominio/formato';
import { mercadoriasDaVisita, ordenarVisitas, resumoPorDia, somaValores, toneladasDaVisita } from '../../src/dominio/historico';
import { linhaDoTempoDaEmpresa, montarLinhaDoTempo } from '../../src/dominio/linhaDoTempo';
import { anosDoPeriodo, diaInicioDoPeriodo, diaSaoPaulo, mesesDoPeriodo } from '../../src/dominio/periodo';
import { normalizarTexto } from '../../src/dominio/texto';
import { AGORA_MS, criarAgora, criarAgoraComVerificacao, criarDiario, criarVisitas } from '../fixtures/dados';

const agora = validarAgora(criarAgora());
const visitas = validarVisitas(criarVisitas());
const dias = validarDiario(criarDiario());
const SEM_FILTRO = { terminal: null, carga: null, sentido: null, empresa: null };

describe('periodo', () => {
  it('converte instantes para o dia de São Paulo', () => {
    expect(diaSaoPaulo(Date.parse('2026-12-10T01:30:00Z'))).toBe('2026-12-09');
    expect(diaSaoPaulo(Date.parse('2026-12-10T03:00:00Z'))).toBe('2026-12-10');
  });

  it('calcula o dia inicial de cada período', () => {
    expect(diaInicioDoPeriodo('7', AGORA_MS)).toBe('2026-12-02');
    expect(diaInicioDoPeriodo('30', AGORA_MS)).toBe('2026-11-09');
    expect(diaInicioDoPeriodo('90', AGORA_MS)).toBe('2026-09-10');
    expect(diaInicioDoPeriodo('todo', AGORA_MS)).toBeNull();
  });

  it('escolhe meses e anos dentro do período, mais recentes primeiro e sem repetir', () => {
    expect(mesesDoPeriodo(['2026-06', '2026-12', '2026-11', '2026-12'], '2026-11-09')).toEqual(['2026-12', '2026-11']);
    expect(mesesDoPeriodo(['2026-06', '2026-12'], null)).toEqual(['2026-12', '2026-06']);
    expect(anosDoPeriodo([2024, 2026, 2025, 2026], '2025-03-01')).toEqual([2026, 2025]);
    expect(anosDoPeriodo([2024, 2026], null)).toEqual([2026, 2024]);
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
    expect(formatarDiaCompleto('2026-12-09')).toBe('09/12/2026');
    expect(formatarDiaCompleto('x')).toBe('x');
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
  it('detecta filtro de categoria', () => {
    expect(temFiltroDeCategoria(SEM_FILTRO)).toBe(false);
    expect(temFiltroDeCategoria({ ...SEM_FILTRO, carga: 'Celulose' })).toBe(true);
    expect(temFiltroDeCategoria({ ...SEM_FILTRO, empresa: 'msc' })).toBe(true);
  });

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

  it('filtra por empresa itens com agência ou operador nulos', () => {
    const itens = [
      { agencia: null, operador: null },
      { agencia: 'ALFA', operador: null },
      { agencia: null, operador: 'ALFAMAR' },
    ];
    expect(filtrarPorEmpresa(itens, 'alfa')).toHaveLength(2);
    expect(filtrarPorEmpresa(itens, null)).toHaveLength(3);
  });

  it('filtra visitas por categoria e período', () => {
    expect(filtrarVisitas(visitas, SEM_FILTRO, null)).toHaveLength(3);
    expect(filtrarVisitas(visitas, SEM_FILTRO, '2026-12-09')).toHaveLength(1);
    expect(filtrarVisitas(visitas, { ...SEM_FILTRO, terminal: 'TVV' }, null)).toHaveLength(2);
    expect(filtrarVisitas(visitas, { ...SEM_FILTRO, carga: 'Fertilizante' }, null)).toHaveLength(1);
    expect(filtrarVisitas(visitas, { terminal: 'TVV', carga: 'Celulose', sentido: 'desembarque', empresa: null }, null)).toHaveLength(0);
    expect(filtrarVisitas(visitas, { ...SEM_FILTRO, empresa: 'multilift' }, null).map((visita) => visita.navio)).toEqual(['NAVIO DOIS']);
  });

  it('retorna só as cargas que correspondem', () => {
    const cargas = visitas[2]?.cargas ?? [];
    expect(cargasCorrespondentes(cargas, { carga: null, sentido: 'embarque' })).toHaveLength(1);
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

describe('linha do tempo', () => {
  it('une atracados e agenda sem duplicar a atracação do mesmo navio e berço', () => {
    const itens = montarLinhaDoTempo(agora);
    expect(itens.filter((item) => item.berco === '102')).toHaveLength(1);
    expect(itens.find((item) => item.berco === '102')?.progresso).toBe(10);
    expect(itens.find((item) => item.berco === '104')?.situacao).toBe('manutencao');
    expect(itens.find((item) => item.berco === '101')?.navio).toBe('ARTEMIS');
    expect(itens.find((item) => item.berco === '101')?.situacao).toBe('programado');
  });

  it('ordena por berço e depois pelo início', () => {
    expect(montarLinhaDoTempo(agora).map((item) => item.berco)).toEqual(['101', '102', '103', '104']);
  });

  it('completa agência e operador do navio programado pelo nome', () => {
    const programado = montarLinhaDoTempo(agora).find((item) => item.berco === '101');
    expect(programado?.agencia).toBe('AGENCIA EXEMPLO');
    expect(programado?.operador).toBe('OPERADOR EXEMPLO');
  });

  it('filtra pela empresa e devolve tudo sem filtro', () => {
    expect(linhaDoTempoDaEmpresa(agora, null)).toHaveLength(4);
    expect(linhaDoTempoDaEmpresa(agora, 'multilift').map((item) => item.navio)).toEqual(['MACAE']);
    expect(linhaDoTempoDaEmpresa(agora, 'inexistente')).toEqual([]);
  });
});

describe('historico', () => {
  it('soma valores de um mapa e devolve nulo quando vazio', () => {
    expect(somaValores(new Map([['a', 2], ['b', 3]]))).toBe(5);
    expect(somaValores(new Map())).toBeNull();
  });

  it('resume por dia em ordem decrescente a partir do dia inicial', () => {
    expect(resumoPorDia(dias, null).map((dia) => dia.dia)).toEqual(['2026-12-09', '2026-12-08', '2026-12-07']);
    expect(resumoPorDia(dias, '2026-12-08').map((dia) => dia.dia)).toEqual(['2026-12-09', '2026-12-08']);
    expect(resumoPorDia(dias, '2027-01-01')).toEqual([]);
  });

  it('ordena as visitas da mais recente para a mais antiga', () => {
    expect(ordenarVisitas(visitas).map((visita) => visita.navio)).toEqual(['NAVIO TRES', 'NAVIO DOIS', 'NAVIO UM']);
  });

  it('lista mercadorias e soma toneladas respeitando carga e sentido', () => {
    const tres = visitas[2];
    if (tres === undefined) {
      throw new Error('fixture sem visita');
    }
    expect(mercadoriasDaVisita(tres, SEM_FILTRO)).toEqual(['Fertilizante', 'Celulose']);
    expect(toneladasDaVisita(tres, SEM_FILTRO)).toBe(10000);
    expect(toneladasDaVisita(tres, { ...SEM_FILTRO, sentido: 'embarque' })).toBe(1000);
    expect(toneladasDaVisita(tres, { ...SEM_FILTRO, carga: 'Café' })).toBeNull();
  });
});
