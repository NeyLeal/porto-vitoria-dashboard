import { describe, expect, it } from 'vitest';
import { ErroDados } from '../../src/dados/erros';
import { validarAcessos, validarAgora, validarSessao } from '../../src/dados/validar';
import { CARGA_HTML, criarAcessos, criarAgora, criarAgoraMalicioso, criarSessao } from '../fixtures/dados';

function falhaCom(funcao: () => unknown, tipo: string): void {
  try {
    funcao();
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroDados);
    expect((erro as ErroDados).tipo).toBe(tipo);
    return;
  }
  throw new Error('Era esperado um erro.');
}

type Registro = Record<string, unknown>;

function comOperacao(ajuste: (operacao: Registro) => void): Registro {
  const agora = criarAgora();
  ajuste((agora['operacoes'] as Registro[])[0] as Registro);
  return agora;
}

describe('validarAgora', () => {
  it('lê o exemplo do contrato v3', () => {
    const agora = validarAgora(criarAgora());
    expect(agora.operacoes).toHaveLength(6);
    expect(agora.fonte).toBe('ok');
    expect(agora.resumo).toEqual({ em_operacao: 4, aguardando: 1, encerradas: 1 });
    const primeira = agora.operacoes[0];
    expect(primeira?.navio).toBe('ETHRA GOLD');
    expect(primeira?.realizado).toEqual({ unidades: 4278, kg: 9500545 });
    expect(primeira?.saldo.kg).toBe(104483);
    expect(primeira?.poroes[0]?.porto_destino).toBe('HOUSTON');
    expect(primeira?.producao[1]?.unidades).toBeNull();
  });

  it.each([1, 2, 4, '3', null, undefined])('rejeita versão %s', (versao) => {
    falhaCom(() => validarAgora({ ...criarAgora(), versao }), 'versao');
  });

  it('rejeita JSON fora do esquema mínimo', () => {
    falhaCom(() => validarAgora(null), 'esquema');
    falhaCom(() => validarAgora([]), 'esquema');
    falhaCom(() => validarAgora({ versao: 3 }), 'esquema');
    falhaCom(() => validarAgora({ ...criarAgora(), operacoes: 'x' }), 'esquema');
    falhaCom(() => validarAgora({ ...criarAgora(), resumo: null }), 'esquema');
    falhaCom(() => validarAgora({ ...criarAgora(), lido_em: 'ontem' }), 'esquema');
  });

  it.each([
    ['tipo', { tipo: 'navio' }],
    ['situação', { situacao: 'atracado' }],
    ['previsto não numérico', { previsto: { unidades: 'NaN', kg: 1 } }],
    ['realizado infinito', { realizado: { unidades: Infinity, kg: 1 } }],
    ['realizado negativo', { realizado: { unidades: -1, kg: 1 } }],
    ['progresso negativo', { progresso_pct: -1 }],
    ['progresso nulo', { progresso_pct: null }],
    ['viagem ausente', { viagem: undefined }],
    ['navio vazio', { navio: '  ' }],
    ['porões fora de lista', { poroes: 'x' }],
    ['produção fora de lista', { producao: {} }],
    ['porão com número negativo', { poroes: [{ porao: '1', planejado_kg: -1, conferido_kg: 0, saldo_kg: 0 }] }],
    ['produção com data inválida', { producao: [{ data: 'ontem', periodo: '13h', porao: '1', unidades: 1, kg: 1 }] }],
    ['produção com turno inválido', { producao: [{ data: '2026-12-10', periodo: 'tarde', porao: '1', unidades: 1, kg: 1 }] }],
    ['produção com kg negativo', { producao: [{ data: '2026-12-10', periodo: '13h', porao: '1', unidades: 1, kg: -3 }] }],
    ['detalhe_lido_em inválido', { detalhe_lido_em: 'x' }],
  ])('rejeita operação com %s', (_nome, ajuste) => {
    const bruto = comOperacao((operacao) => {
      Object.assign(operacao, ajuste);
    });
    falhaCom(() => validarAgora(bruto), 'esquema');
  });

  it('rejeita fonte desconhecida e aceita as quatro conhecidas', () => {
    falhaCom(() => validarAgora({ ...criarAgora(), fonte: 'hackeada' }), 'esquema');
    for (const fonte of ['ok', 'falhou', 'layout_mudou', 'sem_credencial']) {
      expect(validarAgora({ ...criarAgora(), fonte }).fonte).toBe(fonte);
    }
  });

  it('rejeita listas acima do limite sem travar', () => {
    const operacoes = Array.from({ length: 100000 }, () => ({}));
    falhaCom(() => validarAgora({ ...criarAgora(), operacoes }), 'limite');
    falhaCom(() => validarAgora(comOperacao((o) => (o['poroes'] = Array.from({ length: 201 }, () => ({}))))), 'limite');
    falhaCom(() => validarAgora(comOperacao((o) => (o['producao'] = Array.from({ length: 2001 }, () => ({}))))), 'limite');
  });

  it('rejeita texto acima do limite', () => {
    falhaCom(() => validarAgora(comOperacao((o) => (o['operador'] = 'A'.repeat(500)))), 'limite');
    falhaCom(() => validarAgora(comOperacao((o) => (o['navio'] = 'A'.repeat(121)))), 'limite');
    falhaCom(() => validarAgora(comOperacao((o) => (o['produto'] = 'A'.repeat(121)))), 'limite');
  });

  it('aceita saldo negativo, produto nulo e verificado_em ausente', () => {
    const agora = criarAgora();
    delete agora['verificado_em'];
    const lido = validarAgora(agora);
    expect(lido.verificado_em).toBeNull();
    expect(lido.operacoes[0]?.poroes[1]?.saldo_kg).toBeLessThan(0);
    expect(lido.operacoes[3]?.produto).toBeNull();
    expect(lido.operacoes[3]?.detalhe_lido_em).toBeNull();
  });

  it('calcula o saldo do porão quando vem nulo', () => {
    const agora = criarAgora();
    const operacoes = agora['operacoes'] as { poroes: Record<string, unknown>[] }[];
    const porao = operacoes[0]?.poroes[0];
    if (porao === undefined) {
      throw new Error('porão ausente');
    }
    porao['planejado_kg'] = 1000;
    porao['conferido_kg'] = 1200;
    porao['saldo_kg'] = null;
    expect(validarAgora(agora).operacoes[0]?.poroes[0]?.saldo_kg).toBe(-200);
  });

  it('mantém texto com HTML como texto literal', () => {
    const lido = validarAgora(criarAgoraMalicioso());
    expect(lido.operacoes[0]?.navio).toBe(CARGA_HTML);
    expect(lido.operacoes[0]?.operador).toBe('<script>alert(2)</script>');
  });
});

describe('validarAcessos', () => {
  it('lê os registros e mantém HTML como texto', () => {
    const lidos = validarAcessos({ acessos: [...criarAcessos(), { em: '2026-12-09T10:00:00-03:00', usuario: CARGA_HTML, ip: '<b>x</b>', navegador: '<script>1</script>', resultado: 'entrou' }] });
    expect(lidos).toHaveLength(5);
    expect(lidos[0]).toMatchObject({ usuario: 'operador.exemplo', ip: '192.0.2.10', resultado: 'entrou' });
    expect(lidos[4]).toMatchObject({ usuario: CARGA_HTML, ip: '<b>x</b>', navegador: '<script>1</script>' });
  });

  it('troca resultado desconhecido por nulo e descarta itens que não são objetos', () => {
    const lidos = validarAcessos({ acessos: [{ usuario: 'a', resultado: 'hackeado' }, 'texto', null] });
    expect(lidos).toHaveLength(1);
    expect(lidos[0]?.resultado).toBeNull();
  });

  it('rejeita mais de 1000 registros e corpo fora do formato', () => {
    falhaCom(() => validarAcessos({ acessos: new Array(1001).fill({}) as unknown[] }), 'limite');
    falhaCom(() => validarAcessos([]), 'esquema');
    falhaCom(() => validarAcessos({ acessos: 'x' }), 'esquema');
  });
});

describe('validarSessao', () => {
  it('lê usuário e perfil', () => {
    expect(validarSessao(criarSessao(true))).toEqual({ usuario: 'operador.exemplo', admin: true, expira_em: '2026-12-10T02:00:00Z' });
    expect(validarSessao(criarSessao(false)).admin).toBe(false);
  });

  it.each([
    ['admin como texto', { ...criarSessao(), admin: 'true' }],
    ['admin como número', { ...criarSessao(), admin: 1 }],
    ['admin ausente', { usuario: 'a', expira_em: 'x' }],
    ['usuário vazio', { ...criarSessao(), usuario: '' }],
    ['usuário comprido', { ...criarSessao(), usuario: 'a'.repeat(65) }],
    ['expiração ausente', { usuario: 'a', admin: true }],
  ])('rejeita sessão com %s', (_nome, bruto) => {
    falhaCom(() => validarSessao(bruto), 'esquema');
  });

  it('rejeita corpo que não é objeto', () => {
    falhaCom(() => validarSessao(null), 'esquema');
    falhaCom(() => validarSessao([]), 'esquema');
  });
});
