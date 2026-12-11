import { afterEach, describe, expect, it } from 'vitest';
import { ErroDados } from '../../src/dados/erros';
import { gravarPeriodoFila, lerPeriodoFila } from '../../src/dados/preferencias';
import type { NavioFila } from '../../src/dados/tipos';
import { validarFila } from '../../src/dados/validar';
import {
  chegadasNoPeriodo,
  filtrarNaviosFila,
  horasDeEspera,
  horizonteDasPrevisoes,
  listarOperadoresFila,
  listarSentidos,
  listarTerminaisFila,
  naBarraComEspera,
  periodoAlemDoHorizonte,
  resumirCargas,
  textoFontesComFalha,
} from '../../src/dominio/fila';
import { PERIODO_FILA_PADRAO, periodoFilaValido, textosDoPeriodoFila } from '../../src/dominio/periodoFila';
import { AGORA_MS, criarFila, navioFila } from '../fixtures/dados';

function navios(): NavioFila[] {
  return validarFila(criarFila()).navios;
}

function erroDe(acao: () => unknown): ErroDados {
  try {
    acao();
  } catch (erro) {
    if (erro instanceof ErroDados) {
      return erro;
    }
  }
  throw new Error('esperava ErroDados');
}

describe('validarFila', () => {
  it('aceita a resposta do contrato', () => {
    const fila = validarFila(criarFila());
    expect(fila.navios).toHaveLength(6);
    expect(fila.desatualizada).toBe(false);
    expect(fila.fontes).toEqual({ barra: 'ok', esperados: 'ok', lineup: 'ok' });
    expect(fila.navios_ocultos).toBe(0);
  });

  it('descarta o navio inválido e conta os ocultos', () => {
    const base = criarFila();
    const fila = validarFila({
      ...base,
      navios: [
        ...(base['navios'] as unknown[]),
        navioFila({ situacao: 'atracado' }),
        navioFila({ navio: 'X'.repeat(201) }),
        navioFila({ cargas: Array.from({ length: 21 }, () => ({ operacao: null, mercadoria: 'A' })) }),
        navioFila({ cargas: [{ operacao: 'baldeacao' }] }),
        navioFila({ eta: 'amanhã' }),
        navioFila({ comprimento_m: -1 }),
        navioFila({ bandeira: 12 }),
        'texto',
      ],
    });
    expect(fila.navios).toHaveLength(6);
    expect(fila.navios_ocultos).toBe(8);
  });

  it('aceita os campos opcionais null ou ausentes', () => {
    const fila = validarFila({
      ...criarFila(),
      navios: [{ navio: 'SO NOME', situacao: 'esperado', cargas: [{ quantidade: null }] }],
    });
    expect(fila.navios[0]).toMatchObject({ eta: null, agencia: null, comprimento_m: null });
    expect(fila.navios[0]?.cargas[0]).toMatchObject({ operacao: null, mercadoria: null });
  });

  it('descarta só o navio com ETA sem fuso e aceita Z e deslocamento', () => {
    const fila = validarFila({
      ...criarFila(),
      navios: [
        navioFila({ navio: 'SEM FUSO', eta: '2026-12-11T10:00:00' }),
        navioFila({ navio: 'UTC', eta: '2026-12-11T13:00:00Z' }),
        navioFila({ navio: 'LOCAL', eta: '2026-12-11T10:00:00-03:00' }),
      ],
    });
    expect(fila.navios.map((navio) => navio.navio)).toEqual(['UTC', 'LOCAL']);
    expect(fila.navios_ocultos).toBe(1);
  });

  it('recusa datas da raiz sem fuso', () => {
    expect(erroDe(() => validarFila({ ...criarFila(), gerado_em: '2026-12-11T10:00:00' })).tipo).toBe('esquema');
    expect(erroDe(() => validarFila({ ...criarFila(), recebido_em: '2026-12-11T10:00:00' })).tipo).toBe('esquema');
  });

  it('descarta navios com controles de direção nos textos externos', () => {
    const fila = validarFila({
      ...criarFila(),
      navios: [
        navioFila({ navio: 'SEGURO' }),
        navioFila({ operador: 'OUTRO\u202eRODANEP O' }),
        navioFila({ cargas: [{ mercadoria: 'CARGA\u2066FALSA' }] }),
      ],
    });
    expect(fila.navios.map((navio) => navio.navio)).toEqual(['SEGURO']);
    expect(fila.navios_ocultos).toBe(2);
  });

  it('recusa mais de 500 navios', () => {
    const excesso = Array.from({ length: 501 }, () => navioFila({}));
    expect(erroDe(() => validarFila({ ...criarFila(), navios: excesso })).tipo).toBe('limite');
  });

  it.each([
    ['versão diferente', { versao: 2 }, 'versao'],
    ['sem versão', { versao: undefined }, 'versao'],
    ['recebido_em inválido', { recebido_em: 'ontem' }, 'esquema'],
    ['desatualizada não booleana', { desatualizada: 'sim' }, 'esquema'],
    ['fonte com valor desconhecido', { fontes: { barra: 'ok', esperados: 'ok', lineup: 'talvez' } }, 'esquema'],
    ['fonte ausente', { fontes: { barra: 'ok', esperados: 'ok' } }, 'esquema'],
    ['navios que não é lista', { navios: {} }, 'esquema'],
  ])('recusa a resposta com %s', (_nome, campos, tipo) => {
    expect(erroDe(() => validarFila({ ...criarFila(), ...campos })).tipo).toBe(tipo);
  });

  it('recusa o que não é objeto', () => {
    expect(erroDe(() => validarFila(null)).tipo).toBe('esquema');
    expect(erroDe(() => validarFila([])).tipo).toBe('esquema');
  });
});

describe('espera e ordem na barra', () => {
  it('calcula as horas desde a chegada à barra', () => {
    expect(horasDeEspera('2026-12-10T08:45:00-03:00', AGORA_MS)).toBe(12);
    expect(horasDeEspera('2026-12-10T20:00:00-03:00', AGORA_MS)).toBe(0.8);
  });

  it('devolve null sem chegada, data inválida ou no futuro', () => {
    expect(horasDeEspera(null, AGORA_MS)).toBeNull();
    expect(horasDeEspera('2026-12-11T20:00:00-03:00', AGORA_MS)).toBeNull();
  });

  it('ordena pela maior espera e deixa sem horário por último', () => {
    const lista = [
      ...navios().filter((navio) => navio.situacao === 'na_barra'),
      ...validarFila({ ...criarFila(), navios: [navioFila({ navio: 'SEM HORA', situacao: 'na_barra', eta: null })] }).navios,
    ];
    const resultado = naBarraComEspera(lista, AGORA_MS);
    expect(resultado.map((item) => item.navio.navio)).toEqual(['ESTRELA DO SUL', 'MAR DO NORTE', 'SEM HORA']);
    expect(resultado.map((item) => item.horasEspera)).toEqual([24, 12, null]);
  });
});

describe('período e horizonte', () => {
  it.each([
    ['7', ['ONDA ALTA']],
    ['15', ['ONDA ALTA', 'VENTO LESTE']],
    ['30', ['ONDA ALTA', 'VENTO LESTE']],
    ['60', ['ONDA ALTA', 'VENTO LESTE', 'MARE CHEIA']],
    ['todo', ['ONDA ALTA', 'VENTO LESTE', 'MARE CHEIA', 'CABO FRIO']],
  ] as const)('período %s lista as chegadas por ordem de previsão', (periodo, esperados) => {
    expect(chegadasNoPeriodo(navios(), AGORA_MS, periodo).map((navio) => navio.navio)).toEqual(esperados);
  });

  it('ignora esperado sem previsão, previsão passada e navio na barra', () => {
    const lista = validarFila({
      ...criarFila(),
      navios: [
        navioFila({ navio: 'SEM ETA', eta: null }),
        navioFila({ navio: 'ATRASADO', eta: '2026-12-01T08:00:00-03:00' }),
        navioFila({ navio: 'NA BARRA', situacao: 'na_barra', eta: '2026-12-20T08:00:00-03:00' }),
      ],
    }).navios;
    expect(chegadasNoPeriodo(lista, AGORA_MS, 'todo')).toEqual([]);
    expect(horizonteDasPrevisoes(lista, AGORA_MS)).toBeNull();
  });

  it('o horizonte é a maior previsão futura, em dia e mês de São Paulo', () => {
    expect(horizonteDasPrevisoes(navios(), AGORA_MS)).toMatchObject({ dia: '15/03', dias: 94 });
    const noite = validarFila({ ...criarFila(), navios: [navioFila({ eta: '2026-12-25T23:30:00-03:00' })] }).navios;
    expect(horizonteDasPrevisoes(noite, AGORA_MS)?.dia).toBe('25/12');
  });

  it('avisa quando o período passa do horizonte, nunca em Tudo o que houver', () => {
    const curto = validarFila({ ...criarFila(), navios: [navioFila({ eta: '2026-12-20T08:00:00-03:00' })] }).navios;
    const horizonte = horizonteDasPrevisoes(curto, AGORA_MS);
    expect(horizonte).not.toBeNull();
    if (horizonte === null) {
      return;
    }
    expect(periodoAlemDoHorizonte('15', horizonte, AGORA_MS)).toBe(true);
    expect(periodoAlemDoHorizonte('7', horizonte, AGORA_MS)).toBe(false);
    expect(periodoAlemDoHorizonte('todo', horizonte, AGORA_MS)).toBe(false);
  });

  it('o período padrão é Tudo o que houver e valor desconhecido volta ao padrão', () => {
    expect(PERIODO_FILA_PADRAO).toBe('todo');
    expect(periodoFilaValido('90')).toBe('todo');
    expect(periodoFilaValido(null)).toBe('todo');
    expect(periodoFilaValido('15')).toBe('15');
    expect(textosDoPeriodoFila('todo').vazia).toBe('Nenhuma chegada prevista.');
    expect(textosDoPeriodoFila('7').titulo).toBe('Chegadas previstas nos próximos 7 dias');
  });
});

describe('preferência do período', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('guarda e lê a escolha, com padrão quando não há nada ou o valor é inválido', () => {
    expect(lerPeriodoFila()).toBe('todo');
    gravarPeriodoFila('30');
    expect(lerPeriodoFila()).toBe('30');
    window.localStorage.setItem('painel.fila.periodo', 'qualquer coisa');
    expect(lerPeriodoFila()).toBe('todo');
  });
});

describe('filtros, sentidos e cargas', () => {
  it('filtra por operador e terminal com igualdade exata', () => {
    expect(filtrarNaviosFila(navios(), { operador: 'OPERADOR DOIS', terminal: null }).map((n) => n.navio)).toEqual([
      'ESTRELA DO SUL',
      'VENTO LESTE',
    ]);
    expect(filtrarNaviosFila(navios(), { operador: 'OPERADOR', terminal: null })).toEqual([]);
    expect(filtrarNaviosFila(navios(), { operador: 'OPERADOR DOIS', terminal: 'Capuaba' })).toEqual([]);
    expect(filtrarNaviosFila(navios(), { operador: null, terminal: null })).toHaveLength(6);
  });

  it('lista operadores e terminais sem repetir, em ordem', () => {
    expect(listarOperadoresFila(navios())).toEqual(['OPERADOR DOIS', 'OPERADOR UM']);
    expect(listarTerminaisFila(navios())).toEqual(['Capuaba', 'Praia Mole']);
  });

  it('lista os sentidos presentes e resume as cargas', () => {
    const vento = navios().find((navio) => navio.navio === 'VENTO LESTE');
    expect(listarSentidos(vento?.cargas ?? [])).toEqual(['embarque', 'desembarque']);
    expect(resumirCargas(vento?.cargas ?? [])).toBe('CELULOSE (3.000 t); SOJA (500 t)');
    expect(resumirCargas([])).toBe('—');
  });

  it('descreve as fontes que falharam', () => {
    expect(textoFontesComFalha({ barra: 'ok', esperados: 'ok', lineup: 'ok' })).toBeNull();
    expect(textoFontesComFalha({ barra: 'falhou', esperados: 'ok', lineup: 'falhou' })).toBe(
      'Parte da fila pode estar desatualizada (Vports: barra, line-up).',
    );
  });
});
