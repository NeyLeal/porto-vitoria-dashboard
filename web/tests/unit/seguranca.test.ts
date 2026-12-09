import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ_WEB = process.cwd();
const RAIZ_REPO = join(RAIZ_WEB, '..');

function listar(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(pasta, entrada.name);
    return entrada.isDirectory() ? listar(caminho) : [caminho];
  });
}

const PREFERENCIAS = join(RAIZ_WEB, 'src', 'dados', 'preferencias.ts');
const fontes = listar(join(RAIZ_WEB, 'src')).filter((caminho) => /\.(ts|tsx)$/.test(caminho));

describe('código-fonte', () => {
  it('tem arquivos para analisar', () => {
    expect(fontes.length).toBeGreaterThan(20);
  });

  it.each([
    ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['innerHTML', /\binnerHTML\b/],
    ['outerHTML', /\bouterHTML\b/],
    ['insertAdjacentHTML', /insertAdjacentHTML/],
    ['document.write', /document\s*\.\s*write/],
    ['eval', /\beval\s*\(/],
    ['new Function', /new\s+Function\s*\(/],
    ['localStorage', /\blocalStorage\b/],
    ['sessionStorage', /\bsessionStorage\b/],
    ['document.cookie', /document\s*\.\s*cookie/],
  ])('não usa %s', (nome, padrao) => {
    const achados = fontes.filter((caminho) => padrao.test(readFileSync(caminho, 'utf8')));
    expect(achados).toEqual(nome === 'localStorage' ? [PREFERENCIAS] : []);
  });

  it('guarda no localStorage só o período da Fila, com valor validado contra a lista', () => {
    const texto = readFileSync(PREFERENCIAS, 'utf8');
    expect(texto.match(/localStorage\.(get|set|remove)Item\(/g)).toHaveLength(2);
    expect(texto).toContain("'painel.fila.periodo'");
    expect(texto).toContain('periodoFilaValido(');
  });

  it('não carrega recursos de terceiros fixos no código além dos links do rodapé', () => {
    const permitidos = new Set([
      'https://raw.githubusercontent.com',
      'https://api.github.com',
      'https://vports.com.br',
      'https://github.com/NeyLeal/porto-vitoria-dashboard',
    ]);
    const urls = fontes.flatMap((caminho) => readFileSync(caminho, 'utf8').match(/https?:\/\/[^\s'"`)]+/g) ?? []);
    for (const url of urls) {
      expect([...permitidos].some((permitido) => url.startsWith(permitido))).toBe(true);
    }
  });

  it('não usa credenciais nas buscas', () => {
    const cliente = readFileSync(join(RAIZ_WEB, 'src', 'dados', 'cliente.ts'), 'utf8');
    expect(cliente).toContain("credentials: 'omit'");
    expect(cliente).toContain("referrerPolicy: 'no-referrer'");
    const sha = readFileSync(join(RAIZ_WEB, 'src', 'dados', 'shaPrincipal.ts'), 'utf8');
    expect(sha).toContain("credentials: 'omit'");
    expect(sha).toContain("referrerPolicy: 'no-referrer'");
    expect(sha).not.toMatch(/Authorization|token/i);
  });

  it('o index.html não tem scripts inline nem recursos externos', () => {
    const html = readFileSync(join(RAIZ_WEB, 'index.html'), 'utf8');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html).toContain('name="referrer" content="no-referrer"');
  });
});

describe('publicar.yml', () => {
  const texto = readFileSync(join(RAIZ_REPO, '.github', 'workflows', 'publicar.yml'), 'utf8');

  it('dispara só em push na main para web/** e manualmente', () => {
    expect(texto).toMatch(/^on:\n {2}push:\n {4}branches:\n {6}- main\n {4}paths:\n {6}- "web\/\*\*"\n {2}workflow_dispatch:\n/m);
    expect(texto).not.toMatch(/pull_request/);
    expect(texto).not.toMatch(/workflow_run/);
    expect(texto).not.toMatch(/\bschedule\b/);
  });

  it('começa sem permissões e dá só o necessário a cada job', () => {
    expect(texto).toMatch(/^permissions: \{\}$/m);
    expect(texto).toContain('contents: read');
    expect(texto).toContain('pages: write');
    expect(texto).toContain('id-token: write');
    expect(texto).not.toContain('write-all');
    expect(texto).not.toMatch(/contents: write/);
  });

  it('fixa cada ação por SHA completo', () => {
    const usos = [...texto.matchAll(/uses:\s*(\S+)/g)].map((achado) => achado[1] ?? '');
    expect(usos.length).toBeGreaterThanOrEqual(4);
    for (const uso of usos) {
      expect(uso).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
  });

  it('não guarda credenciais do checkout e instala sem scripts', () => {
    expect(texto).toContain('persist-credentials: false');
    expect(texto).toContain('npm ci --ignore-scripts');
  });

  it('não interpola dados do evento em comandos', () => {
    const comandos = texto.split('\n').filter((linha) => /^\s*(- )?run:/.test(linha));
    expect(comandos.length).toBeGreaterThan(0);
    for (const comando of comandos) {
      expect(comando).not.toContain('${{');
    }
    expect(texto).not.toContain('github.event');
    expect(texto).not.toContain('secrets.');
  });

  it('limita o tempo dos jobs e serializa a publicação', () => {
    expect(texto.match(/timeout-minutes:/g)?.length).toBe(2);
    expect(texto).toMatch(/concurrency:\n {2}group: pages\n {2}cancel-in-progress: false/);
    expect(texto).toContain('name: github-pages');
  });
});
