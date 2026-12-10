import { describe, expect, it } from 'vitest';
import type { UserConfig } from 'vite';
import { montarCsp } from '../../src/config/csp';
import configuracao from '../../vite.config';

const CSP_ESPERADA =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

function resolver(command: 'serve' | 'build'): UserConfig {
  if (typeof configuracao !== 'function') {
    throw new Error('A configuração deveria ser uma função.');
  }
  return configuracao({ command, mode: command === 'build' ? 'production' : 'development' });
}

describe('montarCsp', () => {
  it('devolve exatamente a política combinada', () => {
    expect(montarCsp()).toBe(CSP_ESPERADA);
  });

  it('restringe scripts, estilos, conexões e formulários à própria origem', () => {
    const csp = montarCsp();
    expect(csp).toContain("connect-src 'self';");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toMatch(/https?:/);
    expect(csp).not.toContain('github');
  });
});

describe('configuração do Vite', () => {
  it('no desenvolvimento repassa /api para o Worker local, sem mudar a origem', () => {
    const config = resolver('serve');
    expect(config.server?.host).toBe('127.0.0.1');
    expect(config.server?.proxy).toEqual({ '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } });
  });

  it('no build não usa proxy, sem mapas de código e com base na raiz', () => {
    const config = resolver('build');
    expect(config.server?.proxy).toBeUndefined();
    expect(config.build?.sourcemap).toBe(false);
    expect(config.base).toBe('/');
  });

  it('só o build injeta a política de segurança no HTML', () => {
    const plugins = (resolver('build').plugins ?? []).flat() as { name?: string; apply?: string; transformIndexHtml?: () => unknown }[];
    const plugin = plugins.find((item) => item.name === 'csp-no-build');
    expect(plugin?.apply).toBe('build');
    expect(JSON.stringify(plugin?.transformIndexHtml?.())).toContain(CSP_ESPERADA);
  });
});
