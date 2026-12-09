import { describe, expect, it } from 'vitest';
import { ErroDados } from '../../src/dados/erros';
import {
  validarAgora,
  validarBercosMes,
  validarColeta,
  validarDiario,
  validarIndice,
  validarVisitas,
} from '../../src/dados/validar';
import { CARGA_HTML, criarAgora, criarAgoraMalicioso, criarBercosMes, criarColeta, criarDiario, criarIndice, criarVisitas } from '../fixtures/dados';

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

  it('rejeita versão diferente de 1 com mensagem clara', () => {
    falhaCom(() => validarAgora({ ...criarAgora(), versao: 2 }), 'versao');
    falhaCom(() => validarAgora({ ...criarAgora(), versao: undefined }), 'versao');
  });

  it('rejeita JSON fora do esquema mínimo', () => {
    falhaCom(() => validarAgora(null), 'esquema');
    falhaCom(() => validarAgora([]), 'esquema');
    falhaCom(() => validarAgora({ versao: 1 }), 'esquema');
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
    const lido = validarAgora({ ...criarAgora(), fontes: { atracados: 'ok', barra: 'quebrada', lineup: 'layout_mudou' } });
    expect(lido.fontes.get('barra')).toBe('falhou');
    expect(lido.fontes.get('lineup')).toBe('layout_mudou');
  });
});

describe('validarVisitas, validarBercosMes, validarDiario e validarColeta', () => {
  it('lêem os exemplos do contrato', () => {
    expect(validarVisitas(criarVisitas())).toHaveLength(3);
    const horas = validarBercosMes(criarBercosMes());
    expect(horas).toHaveLength(4);
    expect(horas[0]?.bercos.get('102')).toBe('atracado');
    expect(validarDiario(criarDiario())).toHaveLength(3);
    expect(validarColeta(criarColeta()).fontes.get('atracados')?.status).toBe('ok');
  });

  it('rejeitam versão diferente e excesso de itens', () => {
    falhaCom(() => validarVisitas({ ...criarVisitas(), versao: 2 }), 'versao');
    falhaCom(() => validarVisitas({ versao: 1, visitas: new Array(10001).fill({}) as unknown[] }), 'limite');
    falhaCom(() => validarDiario({ versao: 1, dias: new Array(401).fill({}) as unknown[] }), 'limite');
    falhaCom(() => validarBercosMes({ versao: 1, horas: new Array(801).fill({}) as unknown[] }), 'limite');
  });

  it('trata chaves __proto__, constructor e toString como texto comum sem poluir Object.prototype', () => {
    const bruto = JSON.parse(
      '{"versao":1,"dias":[{"dia":"2026-12-09","toneladas_por_mercadoria":{"__proto__":10,"constructor":20,"toString":30,"prototype":5,"Celulose":40},"toneladas_por_terminal":{"__proto__":1},"por_sentido":{"__proto__":2}}]}',
    ) as unknown;
    const dias = validarDiario(bruto);
    const mapa = dias[0]?.toneladas_por_mercadoria;
    expect(mapa?.get('__proto__')).toBe(10);
    expect(mapa?.get('constructor')).toBe(20);
    expect(mapa?.get('toString')).toBe(30);
    expect(mapa?.get('Celulose')).toBe(40);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it('descarta valores numéricos inválidos nos mapas', () => {
    const dias = validarDiario({
      versao: 1,
      dias: [
        { dia: '2026-12-09', toneladas_por_mercadoria: { A: -1, B: 'NaN', C: 5, D: null }, ocupacao_bercos_pct: 250 },
        { dia: 'hoje' },
      ],
    });
    expect(dias).toHaveLength(1);
    expect([...(dias[0]?.toneladas_por_mercadoria.entries() ?? [])]).toEqual([['C', 5]]);
    expect(dias[0]?.ocupacao_bercos_pct).toBeNull();
  });

  it('rejeita mapa com chaves demais', () => {
    const mapa = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`m${String(i)}`, 1]));
    falhaCom(() => validarDiario({ versao: 1, dias: [{ dia: '2026-12-09', toneladas_por_mercadoria: mapa }] }), 'limite');
  });
});

describe('validarIndice', () => {
  it('mantém só valores no formato esperado', () => {
    const indice = validarIndice({
      versao: 1,
      visitas: ['2026-12', '../agora', '2026-12/../../x', 'https://evil.example/x', '2026-13', '__proto__', 2026, '2026-00'],
      bercos: ['2026-11', '2026-1'],
      diario: [2026, 2026.5, -1, 1999, 2101, '2026', 2030],
    });
    expect(indice.visitas).toEqual(['2026-12']);
    expect(indice.bercos).toEqual(['2026-11']);
    expect(indice.diario).toEqual([2026, 2030]);
  });

  it('aceita o índice de exemplo e rejeita excesso de itens', () => {
    expect(validarIndice(criarIndice()).visitas).toEqual(['2026-12']);
    falhaCom(() => validarIndice({ versao: 1, visitas: new Array(1001).fill('2026-12') as unknown[] }), 'limite');
    falhaCom(() => validarIndice({ versao: 3 }), 'versao');
  });
});
