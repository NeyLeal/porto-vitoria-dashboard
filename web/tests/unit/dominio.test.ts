import { describe, expect, it } from 'vitest';
import { validarAgora, validarBercosMes, validarDiario, validarVisitas } from '../../src/dados/validar';
import { agregarDiario, agregarVisitas, ocupacaoPorBerco, topN } from '../../src/dominio/agregacoes';
import { cargasCorrespondentes, filtrarNavios, filtrarVisitas, opcoesDeFiltro, temFiltroDeCategoria } from '../../src/dominio/filtros';
import { chegadasProximos7Dias, horasDeEspera, naBarraComEspera } from '../../src/dominio/fila';
import { formatarDataHora, formatarDia, formatarHoras, formatarNumero, formatarPorcentagem, limparTextoGrafico, SEM_VALOR } from '../../src/dominio/formato';
import { montarItensGantt } from '../../src/dominio/gantt';
import { anosDoPeriodo, diaInicioDoPeriodo, diaSaoPaulo, mesesDoPeriodo } from '../../src/dominio/periodo';
import { AGORA_MS, criarAgora, criarBercosMes, criarDiario, criarVisitas } from '../fixtures/dados';

const agora = validarAgora(criarAgora());
const visitas = validarVisitas(criarVisitas());
const horas = validarBercosMes(criarBercosMes());
const dias = validarDiario(criarDiario());
const SEM_FILTRO = { terminal: null, carga: null, sentido: null };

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

  it('formata números, horas, porcentagens e dias', () => {
    expect(formatarNumero(1234.5)).toBe('1.234,5');
    expect(formatarNumero(null)).toBe(SEM_VALOR);
    expect(formatarHoras(3.5)).toBe('3,5 h');
    expect(formatarPorcentagem(40)).toBe('40%');
    expect(formatarPorcentagem(null)).toBe(SEM_VALOR);
    expect(formatarDia('2026-12-09')).toBe('09/12');
    expect(formatarDia('x')).toBe('x');
  });

  it('limpa texto de gráfico', () => {
    expect(limparTextoGrafico('a{b}c\u0000d\n e')).toBe('a b c d e');
    expect(limparTextoGrafico('x'.repeat(500))).toHaveLength(120);
    expect(limparTextoGrafico('<b>oi</b>')).toBe('<b>oi</b>');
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

  it('lista só as chegadas dos próximos 7 dias em ordem', () => {
    expect(chegadasProximos7Dias(agora.navios, AGORA_MS).map((navio) => navio.navio)).toEqual(['ARTEMIS', 'NORDIC']);
  });
});

describe('filtros', () => {
  it('detecta filtro de categoria', () => {
    expect(temFiltroDeCategoria(SEM_FILTRO)).toBe(false);
    expect(temFiltroDeCategoria({ ...SEM_FILTRO, carga: 'Celulose' })).toBe(true);
  });

  it('filtra navios por terminal, carga e sentido, também combinados', () => {
    expect(filtrarNavios(agora.navios, SEM_FILTRO)).toHaveLength(7);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, terminal: 'TVV' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, carga: 'Café' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { ...SEM_FILTRO, sentido: 'embarque' })).toHaveLength(4);
    expect(filtrarNavios(agora.navios, { terminal: 'TVV', carga: 'Celulose', sentido: 'embarque' })).toHaveLength(2);
    expect(filtrarNavios(agora.navios, { terminal: 'Vitória', carga: 'Celulose', sentido: null })).toHaveLength(0);
  });

  it('filtra visitas por categoria e período', () => {
    expect(filtrarVisitas(visitas, SEM_FILTRO, null)).toHaveLength(3);
    expect(filtrarVisitas(visitas, SEM_FILTRO, '2026-12-09')).toHaveLength(1);
    expect(filtrarVisitas(visitas, { ...SEM_FILTRO, terminal: 'TVV' }, null)).toHaveLength(2);
    expect(filtrarVisitas(visitas, { ...SEM_FILTRO, carga: 'Fertilizante' }, null)).toHaveLength(1);
    expect(filtrarVisitas(visitas, { terminal: 'TVV', carga: 'Celulose', sentido: 'desembarque' }, null)).toHaveLength(0);
  });

  it('retorna só as cargas que correspondem', () => {
    const cargas = visitas[2]?.cargas ?? [];
    expect(cargasCorrespondentes(cargas, { ...SEM_FILTRO, sentido: 'embarque' })).toHaveLength(1);
  });

  it('monta opções ordenadas e sem repetição', () => {
    const opcoes = opcoesDeFiltro(agora.navios);
    expect(opcoes.terminais).toEqual(['Capuaba', 'TVV', 'Vitória']);
    expect(opcoes.cargas).toContain('Celulose');
    expect(opcoes.sentidos).toEqual(['desembarque', 'embarque']);
  });
});

describe('agregacoes', () => {
  it('agrega visitas por mercadoria, terminal e sentido', () => {
    const resultado = agregarVisitas(visitas, SEM_FILTRO);
    expect(resultado.porMercadoria.get('Celulose')).toBe(16000);
    expect(resultado.porTerminal.get('TVV')).toBe(25000);
    expect(resultado.porSentido.get('desembarque')).toBe(11000);
    expect(resultado.esperaMediaH).toBe(11.7);
    expect(resultado.tempoAtracadoMedioH).toBe(35);
    expect(resultado.atracacoes).toBe(3);
    expect(resultado.esperaPorDia).toEqual([
      { dia: '2026-12-08', valor: 15 },
      { dia: '2026-12-09', valor: 5 },
    ]);
  });

  it('aplica filtros de categoria nas cargas', () => {
    const resultado = agregarVisitas(visitas, { ...SEM_FILTRO, carga: 'Celulose' });
    expect(resultado.porMercadoria.size).toBe(1);
    expect(resultado.porMercadoria.get('Celulose')).toBe(16000);
  });

  it('soma só toneladas e devolve vazio sem visitas', () => {
    const vazio = agregarVisitas([], SEM_FILTRO);
    expect(vazio.esperaMediaH).toBeNull();
    expect(vazio.porMercadoria.size).toBe(0);
  });

  it('agrega o diário a partir do dia inicial', () => {
    const tudo = agregarDiario(dias, null);
    expect(tudo.porMercadoria.get('Celulose')).toBe(45000);
    expect(tudo.atracacoes).toBe(9);
    expect(tudo.esperaMediaH).toBe(10);
    expect(tudo.esperaPorDia.map((ponto) => ponto.dia)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    const recorte = agregarDiario(dias, '2026-12-08');
    expect(recorte.porMercadoria.get('Celulose')).toBe(15000);
    expect(recorte.porMercadoria.has('Carga Geral Offshore')).toBe(false);
  });

  it('calcula ocupação por berço e filtra por terminal', () => {
    const terminais = new Map(agora.bercos.map((berco) => [berco.codigo, berco.terminal]));
    const todos = ocupacaoPorBerco(horas, null, terminais, null);
    expect(todos.map((item) => item.berco)).toEqual(['101', '102', '103', '104']);
    expect(todos.find((item) => item.berco === '102')?.pct).toBe(75);
    expect(todos.find((item) => item.berco === '104')?.pct).toBe(0);
    const tvv = ocupacaoPorBerco(horas, null, terminais, 'TVV');
    expect(tvv.map((item) => item.berco)).toEqual(['102']);
    expect(ocupacaoPorBerco(horas, '2026-12-10', terminais, null)).toEqual([]);
  });

  it('ordena e limita o ranking', () => {
    const mapa = new Map([
      ['a', 1],
      ['b', 3],
      ['c', 2],
    ]);
    expect(topN(mapa, 2)).toEqual([
      ['b', 3],
      ['c', 2],
    ]);
  });

  it('não polui o protótipo ao agregar chaves perigosas', () => {
    const perigosas = validarVisitas({
      versao: 1,
      visitas: [
        {
          terminal: '__proto__',
          cargas: [{ operacao: 'constructor', mercadoria: 'toString', quantidade: 5, unidade: 't' }],
          atracou: '2026-12-08T10:00:00-03:00',
        },
      ],
    });
    const resultado = agregarVisitas(perigosas, SEM_FILTRO);
    expect(resultado.porMercadoria.get('toString')).toBe(5);
    expect(resultado.porTerminal.get('__proto__')).toBe(5);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });
});

describe('gantt', () => {
  it('une atracados e agenda sem duplicar a atracação do mesmo navio e berço', () => {
    const itens = montarItensGantt(agora);
    expect(itens.filter((item) => item.berco === '102')).toHaveLength(1);
    expect(itens.find((item) => item.berco === '102')?.progresso).toBe(10);
    expect(itens.find((item) => item.berco === '104')?.tipo).toBe('manutencao');
    expect(itens.find((item) => item.berco === '101')?.descricao).toBe('ARTEMIS');
    expect(itens.map((item) => item.berco)).toEqual(['101', '102', '103', '104']);
  });
});
