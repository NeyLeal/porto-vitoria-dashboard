import { describe, expect, it } from 'vitest';
import {
  listarSentidos,
  resumirCargas,
  ROTULO_SENTIDO,
  TOM_SENTIDO,
  TOM_SITUACAO,
  TOM_SITUACAO_ITEM,
} from '../../src/componentes/rotulos';
import type { Carga } from '../../src/dados/tipos';
import {
  atualizacaoNecessaria,
  LIMITE_ATUALIZACAO_MIN,
  MENSAGEM_ERRO_ATUALIZACAO,
  mensagemAtualizadoEm,
  TITULO_BOTAO_ATUALIZAR,
} from '../../src/dominio/atualizacao';
import { SEM_VALOR } from '../../src/dominio/formato';

function carga(operacao: string | null, mercadoria: string | null, quantidade: number | null): Carga {
  return { operacao, mercadoria, quantidade, unidade: 't', embalagem: null };
}

describe('resumirCargas', () => {
  it('mostra só mercadoria e quantidade, sem o sentido', () => {
    expect(resumirCargas([carga('embarque', 'CELULOSE', 12000)])).toBe('CELULOSE (12.000 t)');
  });

  it('separa várias cargas por ponto e vírgula', () => {
    expect(resumirCargas([carga('embarque', 'CELULOSE', 1000), carga('desembarque', 'TRIGO', null)])).toBe(
      'CELULOSE (1.000 t); TRIGO',
    );
  });

  it('devolve o traço sem cargas', () => {
    expect(resumirCargas([])).toBe(SEM_VALOR);
  });
});

describe('listarSentidos', () => {
  it('lista um sentido', () => {
    expect(listarSentidos([carga('embarque', 'A', 1)])).toEqual(['embarque']);
    expect(listarSentidos([carga('desembarque', 'A', 1)])).toEqual(['desembarque']);
  });

  it('lista os dois sentidos sempre na mesma ordem', () => {
    expect(listarSentidos([carga('desembarque', 'A', 1), carga('embarque', 'B', 1)])).toEqual(['embarque', 'desembarque']);
  });

  it('nao devolve nada sem sentido', () => {
    expect(listarSentidos([])).toEqual([]);
    expect(listarSentidos([carga(null, 'A', 1)])).toEqual([]);
  });
});

describe('tom e rotulo do sentido', () => {
  it('usa verde-agua para embarque e pessego para desembarque', () => {
    expect(TOM_SENTIDO.embarque).toBe('verde-agua');
    expect(TOM_SENTIDO.desembarque).toBe('pessego');
    expect(ROTULO_SENTIDO.embarque).toBe('Embarque');
    expect(ROTULO_SENTIDO.desembarque).toBe('Desembarque');
  });

  it('nao repete tom ja usado nas situacoes', () => {
    const usados = new Set<string>([...Object.values(TOM_SITUACAO), ...Object.values(TOM_SITUACAO_ITEM)]);
    expect(usados.has(TOM_SENTIDO.embarque)).toBe(false);
    expect(usados.has(TOM_SENTIDO.desembarque)).toBe(false);
  });
});

describe('regra dos 20 minutos', () => {
  it('usa uma constante única de 20 minutos', () => {
    expect(LIMITE_ATUALIZACAO_MIN).toBe(20);
    expect(TITULO_BOTAO_ATUALIZAR).toBe('Busca dados novos se a última atualização tiver mais de 20 min');
  });

  it('não atualiza com 20 minutos e atualiza com 21', () => {
    expect(atualizacaoNecessaria(20)).toBe(false);
    expect(atualizacaoNecessaria(21)).toBe(true);
    expect(atualizacaoNecessaria(0)).toBe(false);
  });

  it('atualiza quando não há hora conhecida', () => {
    expect(atualizacaoNecessaria(null)).toBe(true);
  });

  it('usa mensagens curtas', () => {
    expect(mensagemAtualizadoEm('2026-12-09T13:58:00-03:00')).toBe('Dados atualizados em 13:58');
    expect(MENSAGEM_ERRO_ATUALIZACAO).toBe('Falha ao atualizar');
  });
});
