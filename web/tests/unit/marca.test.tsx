import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IconeNavio } from '../../src/componentes/Icones';

const RAIZ = join(import.meta.dirname, '..', '..');

function traçados(texto: string): string[] {
  return [...texto.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1] ?? '');
}

describe('marca', () => {
  const html = readFileSync(join(RAIZ, 'index.html'), 'utf-8');

  it('usa título sem emoji', () => {
    expect(html).toMatch(/<title>Painel do Porto de Vitória<\/title>/);
    expect(/\p{Extended_Pictographic}/u.test(html)).toBe(false);
  });

  it('declara só os três ícones existentes', () => {
    expect(html.match(/<link rel="(icon|apple-touch-icon)"/g)).toHaveLength(3);
  });

  it('desenha no favicon os mesmos cinco traçados do ícone do cabeçalho', () => {
    const favicon = readFileSync(join(RAIZ, 'public', 'favicon.svg'), 'utf-8');
    const esperado = traçados(renderToStaticMarkup(<IconeNavio />));
    expect(esperado).toHaveLength(5);
    expect(traçados(favicon)).toEqual(esperado);
  });
});
