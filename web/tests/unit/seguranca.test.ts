import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ_WEB = process.cwd();

function listar(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(pasta, entrada.name);
    return entrada.isDirectory() ? listar(caminho) : [caminho];
  });
}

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
    ['indexedDB', /\bindexedDB\b/],
    ['console', /\bconsole\s*\./],
    ['XMLHttpRequest', /XMLHttpRequest/],
    ['WebSocket', /\bWebSocket\b/],
    ['sendBeacon', /sendBeacon/],
  ])('não usa %s', (_nome, padrao) => {
    const achados = fontes.filter(
      (caminho) => !(_nome === 'localStorage' && caminho.endsWith('preferencias.ts')) && padrao.test(readFileSync(caminho, 'utf8')),
    );
    expect(achados).toEqual([]);
  });

  it('não cita movimentacao no código do painel e só cita Vports nos textos da aba Fila', () => {
    const textosDaFila = [join('telas', 'Fila.tsx'), join('dominio', 'fila.ts')];
    for (const caminho of fontes) {
      const conteudo = readFileSync(caminho, 'utf8');
      expect(conteudo).not.toMatch(/movimentacao/i);
      if (!textosDaFila.some((permitido) => caminho.endsWith(permitido))) {
        expect(conteudo).not.toMatch(/vports/i);
      }
    }
  });

  it('não monta href nem src a partir dos dados da API', () => {
    for (const caminho of fontes) {
      const texto = readFileSync(caminho, 'utf8');
      expect(texto).not.toMatch(/href=\{(?!URL_REPOSITORIO\}|`#\/\$\{item\.id\}`)/);
      expect(texto).not.toMatch(/\bsrc=\{/);
    }
  });

  it('não carrega recursos de terceiros fixos no código além dos links do rodapé', () => {
    const permitidos = new Set([
      'https://github.com/NeyLeal/porto-vitoria-dashboard',
    ]);
    const urls = fontes.flatMap((caminho) => readFileSync(caminho, 'utf8').match(/https?:\/\/[^\s'"`)]+/g) ?? []);
    for (const url of urls) {
      expect([...permitidos].some((permitido) => url.startsWith(permitido))).toBe(true);
    }
  });

  it('não cita as origens antigas de dados nem a variável de endereço', () => {
    for (const caminho of fontes) {
      const texto = readFileSync(caminho, 'utf8');
      expect(texto).not.toMatch(/raw\.githubusercontent|api\.github\.com|VITE_DADOS_URL|__DADOS_URL__/);
    }
  });

  it('o cliente da API usa só caminhos fixos, cookie do mesmo site, sem token e sem redirecionamento', () => {
    const cliente = readFileSync(join(RAIZ_WEB, 'src', 'dados', 'cliente.ts'), 'utf8');
    expect(cliente).toContain("credentials: 'same-origin'");
    expect(cliente).toContain("referrerPolicy: 'no-referrer'");
    expect(cliente).toContain("cache: 'no-store'");
    expect(cliente).toContain("redirect: 'error'");
    expect(cliente).not.toMatch(/Authorization|token|Bearer/i);
    expect(cliente).not.toMatch(/mode:/);
    expect(cliente.match(/fetch\(/g)).toHaveLength(1);
    const caminhos = [...cliente.matchAll(/CAMINHO_[A-Z]+ = '([^']+)'/g)].map((achado) => achado[1]);
    expect(caminhos).toEqual(['/api/login', '/api/logout', '/api/sessao', '/api/agora', '/api/acessos', '/api/saude', '/api/fila']);
  });

  it('não lê parâmetros de redirecionamento da URL', () => {
    for (const caminho of fontes) {
      const texto = readFileSync(caminho, 'utf8');
      expect(texto).not.toMatch(/location\.search|searchParams|useSearchParams|[?&](next|return|redirect)=/);
      expect(texto).not.toMatch(/location\.(assign|replace)\(|location\.href\s*=/);
    }
  });

  it('não guarda a senha nem a sessão em nenhum armazenamento', () => {
    const entrada = [join(RAIZ_WEB, 'src', 'telas', 'Login.tsx'), join(RAIZ_WEB, 'src', 'App.tsx'), join(RAIZ_WEB, 'src', 'dados', 'cliente.ts')];
    for (const caminho of entrada) {
      expect(readFileSync(caminho, 'utf8')).not.toMatch(/Storage|indexedDB|document\.cookie/);
    }
  });

  it('o index.html não tem scripts inline nem recursos externos', () => {
    const html = readFileSync(join(RAIZ_WEB, 'index.html'), 'utf8');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html).toContain('name="referrer" content="no-referrer"');
  });
});
