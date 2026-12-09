import { describe, expect, it } from 'vitest';
import { montarCsp } from '../../src/config/csp';
import { ErroConfiguracao, resolverDadosUrl, URL_PADRAO_DEV, URL_PADRAO_PRODUCAO } from '../../src/config/dadosUrl';

describe('resolverDadosUrl', () => {
  it('usa o padrão do raw em produção quando a variável está vazia ou ausente', () => {
    expect(resolverDadosUrl(undefined, true).url).toBe(URL_PADRAO_PRODUCAO);
    expect(resolverDadosUrl('   ', true).url).toBe(URL_PADRAO_PRODUCAO);
    expect(resolverDadosUrl('', true).origem).toBe('https://raw.githubusercontent.com');
  });

  it('usa a pasta local no desenvolvimento quando a variável está vazia', () => {
    expect(resolverDadosUrl(undefined, false)).toEqual({ url: URL_PADRAO_DEV, origem: null });
  });

  it('aceita https e garante a barra final', () => {
    const resultado = resolverDadosUrl('https://dados.exemplo.com/pasta', true);
    expect(resultado.url).toBe('https://dados.exemplo.com/pasta/');
    expect(resultado.origem).toBe('https://dados.exemplo.com');
  });

  it('aceita http só para localhost no desenvolvimento', () => {
    expect(resolverDadosUrl('http://localhost:5173/dados', false).url).toBe('http://localhost:5173/dados/');
    expect(resolverDadosUrl('http://127.0.0.1:9000/', false).origem).toBe('http://127.0.0.1:9000');
    expect(() => resolverDadosUrl('http://localhost:5173/dados', true)).toThrow(ErroConfiguracao);
  });

  it('aceita caminho relativo simples só no desenvolvimento', () => {
    expect(resolverDadosUrl('/meus-dados', false)).toEqual({ url: '/meus-dados/', origem: null });
    expect(() => resolverDadosUrl('/meus-dados', true)).toThrow(ErroConfiguracao);
  });

  it.each([
    'http://exemplo.com/',
    'https://usuario:senha@host.com/',
    'https://usuario@host.com/',
    '//host.com/dados/',
    'javascript:alert(1)',
    'data:text/plain,abc',
    'ftp://host.com/',
    'https://host.com/dados/?x=1',
    'https://host.com/dados/#x',
    'nao-e-url',
  ])('rejeita %s em produção', (valor) => {
    expect(() => resolverDadosUrl(valor, true)).toThrow(ErroConfiguracao);
  });

  it.each(['//host.com/dados/', 'javascript:alert(1)', '/../segredo', 'http://exemplo.com/'])(
    'rejeita %s no desenvolvimento',
    (valor) => {
      expect(() => resolverDadosUrl(valor, false)).toThrow(ErroConfiguracao);
    },
  );
});

describe('montarCsp', () => {
  it('restringe scripts, estilos, conexões e formulários', () => {
    const csp = montarCsp('https://raw.githubusercontent.com');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("connect-src 'self' https://raw.githubusercontent.com");
    expect(csp).toContain("img-src 'self' data:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('libera a API do GitHub só junto com o raw.githubusercontent.com e nenhuma outra origem', () => {
    expect(montarCsp('https://raw.githubusercontent.com')).toContain(
      "connect-src 'self' https://raw.githubusercontent.com https://api.github.com;",
    );
    expect(montarCsp('https://dados.exemplo.com')).not.toContain('api.github.com');
    expect(montarCsp(null)).not.toContain('api.github.com');
    const origens = montarCsp('https://raw.githubusercontent.com').match(/https:\/\/[^\s;]+/g);
    expect(origens).toEqual(['https://raw.githubusercontent.com', 'https://api.github.com']);
  });

  it('usa só a própria origem quando não há origem externa', () => {
    expect(montarCsp(null)).toContain("connect-src 'self';");
  });

  it('combina com a origem do padrão de produção', () => {
    const { origem } = resolverDadosUrl(undefined, true);
    expect(montarCsp(origem)).toContain(`connect-src 'self' ${origem ?? ''}`);
  });
});
