import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGORA_ISO,
  BASE_TESTE,
  CARGA_HTML,
  criarAgoraComVerificacao,
  criarAgoraMalicioso,
  rotasCompletas,
  type Rotas,
} from '../fixtures/dados';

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

const LARGURAS_AXE = [390, 1280];

test.describe('acessibilidade', () => {
  for (const largura of LARGURAS_AXE) {
    for (const tela of TELAS) {
      test(`sem violações sérias na tela ${tela.titulo} em ${String(largura)}px`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: 900 });
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        if (tela.hash === '#/historico') {
          await expect(page.getByRole('table', { name: 'Resumo por dia' })).toBeVisible();
        }
        const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }

  test('sem violações sérias com o aviso de coleta atrasada e a dica aberta', async ({ page }) => {
    await preparar(page, { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T11:00:00-03:00') });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'O que é Operador portuário' }).first().click();
    await expect(page.getByText('Coleta atrasada')).toBeVisible();
    const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    const graves = resultado.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test.describe('faixa de atualização', () => {
  test('mostra a hora verificada e o botão em todas as telas', async ({ page }) => {
    await preparar(page, { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao() });
    for (const tela of TELAS) {
      await abrir(page, tela.hash);
      await expect(page.getByRole('region', { name: 'Atualização dos dados' }).getByRole('status')).toContainText('Dados verificados às 13:50');
      await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeVisible();
    }
  });

  test('destaca a coleta atrasada com texto visível', async ({ page }) => {
    await preparar(page, { ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T11:00:00-03:00') });
    await abrir(page, '#/agora');
    await expect(page.getByText('Coleta atrasada')).toBeVisible();
  });
});

test.describe('Agora', () => {
  test('mostra a tabela de navios antes dos cartões de resumo', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const tabela = await page.getByRole('table', { name: 'Navios por situação' }).boundingBox();
    const cartoes = await page.getByRole('list', { name: 'Resumo da situação atual' }).boundingBox();
    expect(tabela).not.toBeNull();
    expect(cartoes).not.toBeNull();
    expect(tabela?.y ?? 0).toBeLessThan(cartoes?.y ?? 0);
  });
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
    await page.locator('select').filter({ has: page.locator('option[value="TVV"]') }).first().selectOption('TVV');
    await expect(page.getByText('2 navios na lista')).toBeVisible();
  });

  test('a dica de Operador portuário abre e fecha pelo teclado', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const dica = page.getByRole('button', { name: 'O que é Operador portuário' });
    await dica.focus();
    await expect(dica).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dica).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Empresa que faz a carga e a descarga do navio, por exemplo MULTILIFT.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dica).toHaveAttribute('aria-expanded', 'false');
  });

  test('o botão Atualizar agora e o filtro de empresa funcionam pelo teclado', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar agora' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('7 navios na lista')).toBeVisible();
    await page.getByLabel('Empresa').focus();
    await page.keyboard.type('multilift');
    await expect(page.getByText('2 navios na lista')).toBeVisible();
  });

  test('a tabela da linha do tempo é alcançável sem gráfico', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/linha-do-tempo');
    await expect(page.getByRole('table', { name: 'Ocupação dos berços' })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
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
      [...document.querySelectorAll('a, button, select, input')]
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
    await expect(page.getByRole('table', { name: 'Resumo por dia' })).toBeVisible();
    const dados = gravacao.urls.filter((url) => url.startsWith(BASE_TESTE)).map((url) => url.slice(BASE_TESTE.length));
    for (const caminho of dados) {
      expect(caminho).toMatch(/^(agora|coleta|indice)\.json$|^visitas\/\d{4}-(0[1-9]|1[0-2])\.json$|^diario\/\d{4}\.json$/);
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
    await expect(page.getByRole('table', { name: 'Navios por situação' }).getByText(CARGA_HTML).first()).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    await page.goto('./#/linha-do-tempo');
    const ocupacao = page.getByRole('table', { name: 'Ocupação dos berços' });
    await expect(ocupacao).toBeVisible();
    await expect(ocupacao.getByText(CARGA_HTML).first()).toBeVisible();
    await page.getByLabel('Empresa').fill('<img src=x onerror=alert(1)>');
    await page.getByLabel('Empresa').fill('((');
    await expect(page.getByText('Nenhuma ocupação para essa empresa.')).toBeVisible();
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
