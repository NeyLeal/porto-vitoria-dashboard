import { describe, expect, it } from 'vitest';
import { ErroDados } from '../../src/dados/erros';
import { validarAgora, validarSaude } from '../../src/dados/validar';
import { textoFalhasSeguidas, textoMotivo, textoUltimaTentativa } from '../../src/dominio/atualizacao';
import { filtrarFalhas, formatarCartoes, formatarOcultadas, formatarSegundos, rotuloEtapa } from '../../src/dominio/saude';
import { criarAgora, criarExecucao, criarSaude } from '../fixtures/dados';

type Registro = Record<string, unknown>;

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

describe('campos novos de /api/agora', () => {
  it('aceita os campos opcionais', () => {
    const lido = validarAgora({
      ...criarAgora(),
      fonte: 'falhou',
      motivo: 'sem_sessao',
      falhas_seguidas: 3,
      intervalo_coleta_s: 60,
    });
    expect(lido).toMatchObject({ motivo: 'sem_sessao', falhas_seguidas: 3, intervalo_coleta_s: 60 });
  });

  it('sem os campos novos fica tudo nulo', () => {
    expect(validarAgora(criarAgora())).toMatchObject({ motivo: null, falhas_seguidas: null, intervalo_coleta_s: null });
  });

  it('motivo fora da lista vira erro_interno', () => {
    expect(validarAgora({ ...criarAgora(), fonte: 'falhou', motivo: 'inventado' }).motivo).toBe('erro_interno');
  });

  it.each([
    ['motivo numérico', { motivo: 7 }],
    ['falhas negativas', { falhas_seguidas: -1 }],
    ['falhas infinitas', { falhas_seguidas: Number.POSITIVE_INFINITY }],
    ['falhas em texto', { falhas_seguidas: '3' }],
    ['intervalo negativo', { intervalo_coleta_s: -60 }],
    ['intervalo em texto', { intervalo_coleta_s: '60' }],
    ['verificado_em inválido', { verificado_em: 'ontem' }],
  ])('rejeita %s', (_nome, ajuste) => {
    falhaCom(() => validarAgora({ ...criarAgora(), ...ajuste }), 'esquema');
  });
});

describe('textos do aviso', () => {
  it('usa o texto de cada motivo conhecido e erro interno nos demais', () => {
    expect(textoMotivo('rede')).toBe('sem conexão com o SCE');
    expect(textoMotivo('vazio')).toBe('erro interno na coleta');
    expect(textoMotivo(null)).toBe('erro interno na coleta');
  });

  it('acrescenta tentativas só a partir de 3 falhas', () => {
    expect(textoFalhasSeguidas(null)).toBe('');
    expect(textoFalhasSeguidas(2)).toBe('');
    expect(textoFalhasSeguidas(3)).toBe(' (3 tentativas seguidas)');
  });
});

describe('validarSaude', () => {
  it('lê a fixture do contrato', () => {
    const saude = validarSaude(criarSaude());
    expect(saude.falhas_seguidas).toBe(1);
    expect(saude.sessao_sce).toBe(true);
    expect(saude.contagem_24h.ok).toBe(1380);
    expect(saude.motivos_24h).toEqual([
      { motivo: 'sem_sessao', total: 4 },
      { motivo: 'tempo_esgotado', total: 8 },
    ]);
    expect(saude.execucoes[0]).toMatchObject({ resultado: 'falhou', etapa: 'ternos', viagens_lidas: 2, mudancas: 3 });
  });

  it('guarda só a contagem de viagens_detalhe', () => {
    const lida = validarSaude(criarSaude()).execucoes[0];
    expect(lida).not.toHaveProperty('viagens_detalhe');
    expect(JSON.stringify(lida)).not.toContain('8299');
  });

  it('aceita lista vazia, execução ignorada, etapa nula e 200 itens', () => {
    expect(validarSaude({ ...criarSaude(), execucoes: [] }).execucoes).toEqual([]);
    const duzentas = Array.from({ length: 200 }, (_, i) => criarExecucao({ id: `e${String(i)}` }));
    expect(validarSaude({ ...criarSaude(), execucoes: duzentas }).execucoes).toHaveLength(200);
    const ignorada = validarSaude({
      ...criarSaude(),
      execucoes: [criarExecucao({ resultado: 'ignorada', motivo: null, etapa: null })],
    }).execucoes[0];
    expect(ignorada).toMatchObject({ resultado: 'ignorada', motivo: null, etapa: null });
  });

  it('motivo e etapa desconhecidos viram erro_interno e nulo; chave desconhecida soma em erro_interno', () => {
    const saude = validarSaude({
      ...criarSaude(),
      motivos_24h: { inventado: 2, erro_interno: 1 },
      execucoes: [criarExecucao({ motivo: 'inventado', etapa: 'inventada' })],
    });
    expect(saude.execucoes[0]).toMatchObject({ motivo: 'erro_interno', etapa: null });
    expect(saude.motivos_24h).toEqual([{ motivo: 'erro_interno', total: 3 }]);
  });

  it.each([
    ['raiz fora de objeto', null],
    ['agora inválido', { agora: 'x' }],
    ['falhas negativas', { falhas_seguidas: -1 }],
    ['falhas não finitas', { falhas_seguidas: Number.POSITIVE_INFINITY }],
    ['intervalo em texto', { intervalo_coleta_s: '60' }],
    ['sessao_sce em texto', { sessao_sce: 'sim' }],
    ['data de bloqueio inválida', { login_bloqueado_ate: 'amanhã' }],
    ['contagem negativa', { contagem_24h: { ok: -1 } }],
    ['contagem fora de objeto', { contagem_24h: [] }],
    ['motivos com texto', { motivos_24h: { rede: 'x' } }],
    ['execuções fora de lista', { execucoes: {} }],
  ])('rejeita %s', (_nome, ajuste) => {
    const bruto = ajuste === null ? null : { ...criarSaude(), ...(ajuste as Registro) };
    falhaCom(() => validarSaude(bruto), 'esquema');
  });

  it.each([
    ['resultado desconhecido', { resultado: 'estranho' }],
    ['ms negativo', { ms: -1 }],
    ['ms não finito', { ms: Number.NaN }],
    ['início inválido', { inicio: 'x' }],
    ['id vazio', { id: ' ' }],
    ['requisições em texto', { requisicoes: '7' }],
    ['viagens_detalhe fora de lista', { viagens_detalhe: 'a' }],
    ['motivo numérico', { motivo: 3 }],
    ['etapa numérica', { etapa: 3 }],
    ['status_http em texto', { status_http: '200' }],
    ['cartões em texto', { cartoes: '14' }],
    ['cartões negativos', { cartoes: -1 }],
    ['cartões não finitos', { cartoes: Number.POSITIVE_INFINITY }],
  ])('descarta só a execução com %s e conta a ocultada', (_nome, ajuste) => {
    const saude = validarSaude({
      ...criarSaude(),
      execucoes: [criarExecucao({ id: 'a' }), criarExecucao(ajuste), criarExecucao({ id: 'c' })],
    });
    expect(saude.execucoes.map((e) => e.id)).toEqual(['a', 'c']);
    expect(saude.execucoes_ocultas).toBe(1);
  });

  it('descarta item que não é objeto e execução acima dos limites do item', () => {
    const saude = validarSaude({
      ...criarSaude(),
      execucoes: [
        null,
        'x',
        criarExecucao({ id: 'x'.repeat(65) }),
        criarExecucao({ viagens_detalhe: Array.from({ length: 5001 }, () => '1') }),
        criarExecucao({ id: 'ok' }),
      ],
    });
    expect(saude.execucoes.map((e) => e.id)).toEqual(['ok']);
    expect(saude.execucoes_ocultas).toBe(4);
  });

  it('não oculta nada quando todas as execuções são válidas', () => {
    expect(validarSaude(criarSaude()).execucoes_ocultas).toBe(0);
  });

  it('aceita null em cartões, motivo, etapa e status_http de cada execução', () => {
    const saude = validarSaude({
      ...criarSaude(),
      execucoes: [criarExecucao({ cartoes: null, motivo: null, etapa: null, status_http: null })],
    });
    expect(saude.execucoes[0]).toMatchObject({ cartoes: null, motivo: null, etapa: null, status_http: null });
    expect(saude.execucoes_ocultas).toBe(0);
  });

  it('aceita cartões ausente', () => {
    const execucao = criarExecucao();
    delete execucao['cartoes'];
    expect(validarSaude({ ...criarSaude(), execucoes: [execucao] }).execucoes[0]).toMatchObject({ cartoes: null });
  });

  it('aceita null em ultima_execucao, ultima_leitura_boa e login_bloqueado_ate', () => {
    const saude = validarSaude({
      ...criarSaude(),
      ultima_execucao: null,
      ultima_leitura_boa: null,
      login_bloqueado_ate: null,
    });
    expect(saude).toMatchObject({ ultima_execucao: null, ultima_leitura_boa: null, login_bloqueado_ate: null });
  });

  it('rejeita listas acima do limite', () => {
    const muitas = Array.from({ length: 501 }, () => ({}));
    falhaCom(() => validarSaude({ ...criarSaude(), execucoes: muitas }), 'limite');
  });
});

describe('textos da última tentativa e das ocultadas', () => {
  it('mostra horário, motivo e tentativas seguidas', () => {
    expect(
      textoUltimaTentativa({ motivo: 'login_recusado', falhas_seguidas: 12, ultima_execucao: '2026-12-11T10:05:00-03:00' }),
    ).toBe('Última tentativa às 10:05: o SCE recusou o login (12 tentativas seguidas).');
  });

  it('sem horário mostra só Última tentativa', () => {
    expect(textoUltimaTentativa({ motivo: 'rede', falhas_seguidas: 1, ultima_execucao: null })).toBe(
      'Última tentativa: sem conexão com o SCE.',
    );
  });

  it('sem motivo não mostra nada', () => {
    expect(textoUltimaTentativa({ motivo: null, falhas_seguidas: 5, ultima_execucao: '2026-12-11T10:05:00-03:00' })).toBeNull();
  });

  it('formata cartões e o aviso de ocultadas', () => {
    expect(formatarCartoes(null)).toBe('—');
    expect(formatarCartoes(0)).toBe('0');
    expect(formatarCartoes(14)).toBe('14');
    expect(formatarOcultadas(1)).toBe('1 execução com formato inesperado foi ocultada.');
    expect(formatarOcultadas(3)).toBe('3 execuções com formato inesperado foram ocultadas.');
  });
});

describe('domínio da saúde', () => {
  it('o filtro só falhas deixa falhou, layout_mudou e sem_credencial', () => {
    const execucoes = validarSaude(criarSaude()).execucoes;
    expect(filtrarFalhas(execucoes, true).map((e) => e.resultado)).toEqual(['falhou', 'layout_mudou', 'sem_credencial']);
    expect(filtrarFalhas(execucoes, false)).toHaveLength(6);
  });

  it('formata segundos e etapas', () => {
    expect(formatarSegundos(4210)).toBe('4,2');
    expect(formatarSegundos(0)).toBe('0,0');
    expect(rotuloEtapa(null)).toBe('—');
    expect(rotuloEtapa('ternos')).toBe('Ternos');
  });
});
