import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGORA_ISO, BASE_TESTE, CARGA_HTML, criarAgoraMalicioso, rotasCompletas, type Rotas } from '../fixtures/dados';

const TELAS = [
  { hash: '#/agora', titulo: 'Agora' },
  { hash: '#/fila', titulo: 'Fila' },
  { hash: '#/linha-do-tempo', titulo: 'Linha do tempo' },
  { hash: '#/historico', titulo: 'Histórico' },
];

interface Gravacao {
  urls: string[];
  violacoesCsp: string[];
  errosPagina: string[];
}

async function preparar(page: Page, rotas: Rotas = rotasCompletas()): Promise<Gravacao> {
  const gravacao: Gravacao = { urls: [], violacoesCsp: [], errosPagina: [] };
  await page.clock.setFixedTime(AGORA_ISO);
  page.on('request', (requisicao) => {
    gravacao.urls.push(requisicao.url());
  });
  page.on('console', (mensagem) => {
    if (mensagem.text().includes('Content Security Policy')) {
      gravacao.violacoesCsp.push(mensagem.text());
    }
  });
  page.on('pageerror', (erro) => {
    gravacao.errosPagina.push(erro.message);
  });
  await page.route('https://raw.githubusercontent.com/**', async (rota) => {
    const url = rota.request().url();
    const caminho = url.startsWith(BASE_TESTE) ? url.slice(BASE_TESTE.length) : '';
    if (caminho in rotas) {
      await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rotas[caminho]) });
      return;
    }
    await rota.fulfill({ status: 404, body: 'nao encontrado' });
  });
  return gravacao;
}

async function abrir(page: Page, hash: string): Promise<void> {
  await page.goto(`./${hash}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Painel do Porto de Vitória' })).toBeVisible();
  await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0);
}

test.describe('acessibilidade', () => {
  for (const tela of TELAS) {
    test(`sem violações sérias na tela ${tela.titulo}`, async ({ page }) => {
      await preparar(page);
      await abrir(page, tela.hash);
      await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
      if (tela.hash === '#/historico') {
        await expect(page.getByText('Indicadores lidos do resumo diário do período.')).toBeVisible();
      }
      const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    });
  }
});

test.describe('teclado', () => {
  test('o primeiro Tab leva ao link de pular e Enter foca o conteúdo', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('navega entre as telas só com o teclado', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await page.getByRole('link', { name: 'Fila' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Fila' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Fila' })).toHaveAttribute('aria-current', 'page');
  });

  test('o foco das abas do cabeçalho usa contorno claro', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await page.getByRole('link', { name: 'Fila' }).focus();
    await expect(page.getByRole('link', { name: 'Fila' })).toHaveCSS('outline-color', 'rgb(253, 230, 138)');
  });

  test('o filtro de terminal funciona pelo teclado', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText('7 navios na lista')).toBeVisible();
    await page.getByLabel('Terminal').selectOption('TVV');
    await expect(page.getByText('2 navios na lista')).toBeVisible();
  });

  test('a tabela alternativa do gráfico abre pelo teclado', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/linha-do-tempo');
    const resumo = page.getByText('Ver como tabela');
    await resumo.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('table', { name: 'Ocupação dos berços (tabela)' })).toBeVisible();
  });
});

test.describe('responsivo', () => {
  for (const largura of [320, 768, 1920]) {
    test(`sem rolagem horizontal da página em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      for (const tela of TELAS) {
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sobra, tela.titulo).toBeLessThanOrEqual(0);
      }
    });
  }

  test('alvos de toque com pelo menos 24px', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 320, height: 800 });
    await abrir(page, '#/agora');
    const menores = await page.evaluate(() =>
      [...document.querySelectorAll('a, button, select, summary')]
        .filter((elemento) => !elemento.closest('.pular'))
        .map((elemento) => ({ nome: elemento.textContent.trim(), caixa: elemento.getBoundingClientRect() }))
        .filter(({ caixa }) => caixa.width > 0 && (caixa.width < 24 || caixa.height < 24))
        .map(({ nome }) => nome),
    );
    expect(menores).toEqual([]);
  });
});

test.describe('segurança', () => {
  test('o build traz a CSP e o referrer', () => {
    const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8').replaceAll('&#39;', "'");
    for (const diretiva of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "connect-src 'self' https://raw.githubusercontent.com",
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ]) {
      expect(html).toContain(diretiva);
    }
    expect(html).not.toContain('unsafe-inline');
    expect(html).not.toContain('unsafe-eval');
    expect(html).toContain('name="referrer" content="no-referrer"');
  });

  test('só pede recursos da própria origem e do raw.githubusercontent.com, sem violar a CSP', async ({ page, baseURL }) => {
    const gravacao = await preparar(page);
    for (const tela of TELAS) {
      await abrir(page, tela.hash);
    }
    const origemPropria = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
    const externas = gravacao.urls
      .filter((url) => !url.startsWith('data:') && !url.startsWith('blob:'))
      .filter((url) => new URL(url).origin !== origemPropria && new URL(url).origin !== 'https://raw.githubusercontent.com');
    expect(externas).toEqual([]);
    expect(gravacao.violacoesCsp).toEqual([]);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('só busca arquivos de dados do contrato', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/historico');
    await expect(page.getByText('Indicadores lidos do resumo diário do período.')).toBeVisible();
    const dados = gravacao.urls.filter((url) => url.startsWith(BASE_TESTE)).map((url) => url.slice(BASE_TESTE.length));
    for (const caminho of dados) {
      expect(caminho).toMatch(/^(agora|coleta|indice)\.json$|^(visitas|bercos)\/\d{4}-(0[1-9]|1[0-2])\.json$|^diario\/\d{4}\.json$/);
    }
  });

  test('texto com HTML nos dados aparece como texto e não executa', async ({ page }) => {
    const gravacao = await preparar(page, { ...rotasCompletas(), 'agora.json': criarAgoraMalicioso() });
    let dialogo = false;
    page.on('dialog', async (d) => {
      dialogo = true;
      await d.dismiss();
    });
    await abrir(page, '#/agora');
    await expect(page.getByText(CARGA_HTML).first()).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    await page.goto('./#/linha-do-tempo');
    await page.getByText('Ver como tabela').click();
    await expect(page.getByText(CARGA_HTML).first()).toBeVisible();
    expect(dialogo).toBe(false);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('links externos têm noopener e noreferrer', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const links = page.locator('a[target="_blank"]');
    expect(await links.count()).toBeGreaterThan(0);
    for (const rel of await links.evaluateAll((elementos) => elementos.map((e) => e.getAttribute('rel') ?? ''))) {
      expect(rel).toContain('noopener');
      expect(rel).toContain('noreferrer');
    }
  });
});

test.describe('estados', () => {
  test('mostra erro com botão de repetir quando os dados não carregam', async ({ page }) => {
    await preparar(page, {});
    await abrir(page, '#/agora');
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar os dados do painel.');
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('mostra o horário de Brasília no rodapé', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByRole('contentinfo')).toContainText('09/12/2026 13:30');
  });
});
