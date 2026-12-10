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

describe('validarAgora', () => {
  it('lê o arquivo de exemplo do contrato', () => {
    const agora = validarAgora(criarAgora());
    expect(agora.navios).toHaveLength(7);
    expect(agora.bercos).toHaveLength(4);
    expect(agora.resumo.atracados).toBe(2);
    expect(agora.fontes.get('atracados')).toBe('ok');
    expect(agora.coletado_em).toBe('2026-12-09T13:30:00-03:00');
  });

  it('rejeita versão diferente de 2 com mensagem clara', () => {
    falhaCom(() => validarAgora({ ...criarAgora(), versao: 1 }), 'versao');
    falhaCom(() => validarAgora({ ...criarAgora(), versao: 3 }), 'versao');
    falhaCom(() => validarAgora({ ...criarAgora(), versao: undefined }), 'versao');
  });

  it('rejeita JSON fora do esquema mínimo', () => {
    falhaCom(() => validarAgora(null), 'esquema');
    falhaCom(() => validarAgora([]), 'esquema');
    falhaCom(() => validarAgora({ versao: 2 }), 'esquema');
    falhaCom(() => validarAgora({ ...criarAgora(), navios: 'x' }), 'esquema');
    falhaCom(() => validarAgora({ ...criarAgora(), resumo: null }), 'esquema');
  });

  it('rejeita listas acima do limite sem travar', () => {
    const navios = Array.from({ length: 100000 }, () => ({ situacao: 'atracado' }));
    falhaCom(() => validarAgora({ ...criarAgora(), navios }), 'limite');
    const bercos = Array.from({ length: 501 }, () => ({}));
    falhaCom(() => validarAgora({ ...criarAgora(), bercos }), 'limite');
  });

  it('limita progresso a 0-100 e descarta números e datas inválidos', () => {
    const agora = criarAgora();
    const navios = agora['navios'] as Record<string, unknown>[];
    Object.assign(navios[0] as object, { progresso_pct: -5, eta: 'ontem', comprimento_m: 'NaN' });
    Object.assign(navios[1] as object, { progresso_pct: 250, atracou_em: '2026-13-45T99:00:00-03:00' });
    Object.assign(navios[2] as object, { progresso_pct: 'NaN' });
    const lido = validarAgora(agora);
    expect(lido.navios[0]?.progresso_pct).toBe(0);
    expect(lido.navios[0]?.eta).toBeNull();
    expect(lido.navios[0]?.comprimento_m).toBeNull();
    expect(lido.navios[1]?.progresso_pct).toBe(100);
    expect(lido.navios[1]?.atracou_em).toBeNull();
    expect(lido.navios[2]?.progresso_pct).toBeNull();
  });

  it('descarta navios com situação desconhecida e eventos com datas invertidas', () => {
    const agora = criarAgora();
    (agora['navios'] as unknown[]).push({ situacao: 'voando' }, 'texto', null);
    (agora['agenda_bercos'] as unknown[]).push({
      berco: '101',
      inicio: '2026-12-10T10:00:00-03:00',
      fim: '2026-12-10T09:00:00-03:00',
      tipo: 'atracacao',
      descricao: 'x',
    });
    const lido = validarAgora(agora);
    expect(lido.navios).toHaveLength(7);
    expect(lido.agenda_bercos).toHaveLength(3);
  });

  it('mantém texto com HTML como texto literal', () => {
    const lido = validarAgora(criarAgoraMalicioso());
    expect(lido.navios[0]?.navio).toBe(CARGA_HTML);
    expect(lido.navios[0]?.cargas[0]?.mercadoria).toBe(CARGA_HTML);
  });

  it('marca fonte com valor desconhecido como falha', () => {
    const lido = validarAgora({ ...criarAgora(), fontes: { atracados: 'ok', barra: 'quebrada', lineup: 'layout_mudou', sce: 'sem_credencial' } });
    expect(lido.fontes.get('sce')).toBe('sem_credencial');
    expect(lido.fontes.get('barra')).toBe('falhou');
    expect(lido.fontes.get('lineup')).toBe('layout_mudou');
  });
});

describe('conferências do SCE em validarAgora', () => {
  function agoraComConferencia(conferencia: unknown): ReturnType<typeof validarAgora> {
    const agora = criarAgora();
    (agora['navios'] as Record<string, unknown>[])[0]!['conferencias'] = [conferencia];
    return validarAgora(agora);
  }

  it('lê a conferência e limita porões e produção', () => {
    const lido = agoraComConferencia({
      viagem: '2026/1',
      tipo: 'volume',
      encerrada: false,
      lido_em: '2026-12-09T13:00:00-03:00',
      previsto: { unidades: null, kg: 1000 },
      realizado: { unidades: null, kg: 400 },
      saldo: { unidades: null, kg: 600 },
      progresso_pct: 40,
      poroes: new Array(300).fill({ porao: '1', carga: 'CARGA' }) as unknown[],
      producao: new Array(2500).fill({ data: '2026-12-09', porao: '1', kg: 1 }) as unknown[],
    });
    const conferencia = lido.navios[0]?.conferencias[0];
    expect(conferencia?.progresso_pct).toBe(40);
    expect(conferencia?.poroes).toHaveLength(200);
    expect(conferencia?.producao).toHaveLength(2000);
  });

  it('descarta conferência de tipo desconhecido e mantém lista vazia por padrão', () => {
    expect(agoraComConferencia({ tipo: 'outro' }).navios[0]?.conferencias).toEqual([]);
    expect(validarAgora(criarAgora()).navios[1]?.conferencias).toEqual([]);
  });

  it('limita o número de conferências por navio', () => {
    const agora = criarAgora();
    (agora['navios'] as Record<string, unknown>[])[0]!['conferencias'] = new Array(30).fill({ tipo: 'volume' }) as unknown[];
    expect(validarAgora(agora).navios[0]?.conferencias).toHaveLength(20);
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
