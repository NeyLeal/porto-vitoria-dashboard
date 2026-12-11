import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGORA_ISO,
  CARGA_HTML,
  criarAcessos,
  criarAgora,
  criarAgoraMalicioso,
  criarExecucao,
  criarFila,
  criarSaude,
  criarSessao,
  navioFila,
  SENHA_FICTICIA,
  USUARIO_FICTICIO,
} from '../fixtures/dados';

const CONTAGEM = '5 navios · 6 operações';

const CSP_ESPERADA =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

type Resposta = (rota: Route, numero: number) => Promise<void>;

interface Opcoes {
  admin?: boolean;
  logado?: boolean;
  acessos?: unknown;
  saude?: unknown;
  fila?: unknown;
  respostas?: Record<string, Resposta>;
}

interface Gravacao {
  urls: string[];
  chamadas: string[];
  violacoesCsp: string[];
  errosPagina: string[];
  logado: boolean;
  admin: boolean;
}

function json(rota: Route, status: number, corpo: unknown): Promise<void> {
  return rota.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) });
}

function erro(rota: Route, status: number, codigo: string, mensagem: string): Promise<void> {
  return json(rota, status, { erro: codigo, mensagem });
}

async function preparar(page: Page, agora: Record<string, unknown> = criarAgora(), opcoes: Opcoes = {}): Promise<Gravacao> {
  const gravacao: Gravacao = {
    urls: [],
    chamadas: [],
    violacoesCsp: [],
    errosPagina: [],
    logado: opcoes.logado ?? true,
    admin: opcoes.admin ?? false,
  };
  await page.clock.setFixedTime(AGORA_ISO);
  page.on('request', (requisicao) => {
    gravacao.urls.push(requisicao.url());
  });
  page.on('console', (mensagem) => {
    if (mensagem.text().includes('Content Security Policy')) {
      gravacao.violacoesCsp.push(mensagem.text());
    }
  });
  page.on('pageerror', (e) => {
    gravacao.errosPagina.push(e.message);
  });
  await page.route('**/api/**', async (rota) => {
    const requisicao = rota.request();
    const chave = `${requisicao.method()} ${new URL(requisicao.url()).pathname}`;
    gravacao.chamadas.push(chave);
    const personalizada = opcoes.respostas?.[chave];
    if (personalizada !== undefined) {
      await personalizada(rota, gravacao.chamadas.filter((c) => c === chave).length);
      return;
    }
    switch (chave) {
      case 'GET /api/sessao':
        await (gravacao.logado ? json(rota, 200, criarSessao(gravacao.admin)) : erro(rota, 401, 'nao_autenticado', 'Sessão inválida.'));
        return;
      case 'POST /api/login':
        gravacao.logado = true;
        await rota.fulfill({ status: 204 });
        return;
      case 'POST /api/logout':
        gravacao.logado = false;
        await rota.fulfill({ status: 204 });
        return;
      case 'GET /api/agora':
        await (gravacao.logado ? json(rota, 200, agora) : erro(rota, 401, 'nao_autenticado', 'Sessão inválida.'));
        return;
      case 'GET /api/acessos':
        await (gravacao.admin ? json(rota, 200, { acessos: opcoes.acessos ?? criarAcessos() }) : erro(rota, 403, 'proibido', 'Acesso restrito.'));
        return;
      case 'GET /api/fila':
        await (gravacao.logado ? json(rota, 200, opcoes.fila ?? criarFila()) : erro(rota, 401, 'nao_autenticado', 'Sessão inválida.'));
        return;
      case 'GET /api/saude':
        await (gravacao.admin ? json(rota, 200, opcoes.saude ?? criarSaude()) : erro(rota, 403, 'proibido', 'Acesso restrito.'));
        return;
      default:
        await rota.fulfill({ status: 404, body: 'nao encontrado' });
    }
  });
  return gravacao;
}

async function escolher(page: Page, rotulo: string, opcao: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${rotulo}`) }).click();
  await page.getByRole('option', { name: opcao, exact: true }).click();
}

async function abrir(page: Page, hash: string): Promise<void> {
  await page.goto(`./${hash}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Painel do Porto de Vitória' })).toBeVisible();
  await expect(page.getByText('Carregando', { exact: false })).toHaveCount(0);
}

async function entrar(page: Page, usuario = USUARIO_FICTICIO, senha = SENHA_FICTICIA): Promise<void> {
  await page.getByLabel('Usuário').fill(usuario);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

async function semViolacoes(page: Page): Promise<string[]> {
  const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  return resultado.violations.map((v) => `${v.id}: ${v.help}`);
}

const LARGURAS_AXE = [375, 1280];

const SEM_DADOS_COM_MOTIVO = {
  erro: 'sem_dados',
  mensagem: 'Ainda não há dados. Tente em alguns minutos.',
  motivo: 'login_recusado',
  falhas_seguidas: 12,
  ultima_execucao: '2026-12-11T10:05:00-03:00',
};

function saudeComCartoesNulos(): Record<string, unknown> {
  return {
    ...criarSaude(),
    execucoes: [
      criarExecucao({ id: 'n1', cartoes: null, motivo: 'login_recusado', etapa: null, status_http: null }),
      criarExecucao({ id: 'n2', cartoes: null, motivo: null, etapa: null, status_http: null, resultado: 'ok' }),
      criarExecucao({ id: 'ruim', ms: -1 }),
      criarExecucao({ id: 'bom', cartoes: 14 }),
    ],
  };
}

const FONTE_FALHANDO = {
  ...criarAgora(),
  fonte: 'falhou',
  motivo: 'sem_sessao',
  falhas_seguidas: 5,
  intervalo_coleta_s: 60,
};


const CAPTURAS = process.env['CAPTURAS_DIR'];

async function semRolagemLateral(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function semEstouroNoDetalhe(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raiz = document.querySelector('.detalhe');
    if (raiz === null) {
      return ['detalhe ausente'];
    }
    const limite = raiz.getBoundingClientRect();
    return [raiz, ...raiz.querySelectorAll('*')]
      .filter((elemento) => elemento.getBoundingClientRect().right > limite.right + 1)
      .map((elemento) => elemento.tagName.toLowerCase() + '.' + elemento.className);
  });
}

async function abrirDetalhe(page: Page, navio: string): Promise<void> {
  await page.getByRole('button', { name: navio, exact: true }).click();
  await expect(page.getByRole('button', { name: navio, exact: true })).toHaveAttribute('aria-expanded', 'true');
}

test.describe('acessibilidade', () => {
  for (const largura of LARGURAS_AXE) {
    test(`sem violações na lista em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText(CONTAGEM)).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações com o detalhe de volume aberto em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await abrirDetalhe(page, 'ETHRA GOLD');
      await expect(page.getByRole('heading', { level: 4, name: 'Detalhe de ETHRA GOLD' })).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações com o detalhe de contêiner em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await abrirDetalhe(page, 'GREEN KOTKA');
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações com a fonte falhando em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, FONTE_FALHANDO);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText(/não foi atualizada/)).toBeVisible();
      await expect(page.getByText(/5 tentativas seguidas/)).toBeVisible();
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações no estado vazio em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, { ...criarAgora(), operacoes: [] });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText('Nenhuma operação')).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações com a lista de filtro aberta em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await page.getByRole('button', { name: /^Terminal/ }).click();
      await expect(page.getByRole('combobox', { name: 'Pesquisar em Terminal' })).toBeFocused();
      expect(await semViolacoes(page)).toEqual([]);
    });

    test(`sem violações com a lista do Operador aberta em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await page.getByRole('button', { name: /^Operador/ }).click();
      await expect(page.getByRole('combobox', { name: 'Pesquisar em Operador' })).toBeFocused();
      expect(await semViolacoes(page)).toEqual([]);
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });

    test(`os quatro filtros ficam visíveis sem rolagem lateral em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      for (const rotulo of ['Operador', 'Terminal', 'Tipo', 'Situação']) {
        await expect(page.getByRole('button', { name: new RegExp(`^${rotulo}`) })).toBeVisible();
      }
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('Agora', () => {
  test('mostra hora da leitura do SCE e botão Atualizar', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText('SCE lido às 20:40')).toBeVisible();
    await expect(page.getByText('(há 4 min)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atualizar', exact: true })).toBeVisible();
  });

  test('avisa com texto visível quando a fonte falha', async ({ page }) => {
    await preparar(page, { ...criarAgora(), fonte: 'layout_mudou', motivo: 'layout_mudou' });
    await abrir(page, '#/agora');
    await expect(page.getByRole('status').filter({ hasText: /formato da página do SCE mudou/ }).first()).toBeVisible();
  });

  test('só mostra dados do SCE: sem Vports', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
    const corpo = (await page.locator('body').innerText()).toLowerCase();
    expect(corpo).not.toMatch(/vports|berços livres|atracados/);
    expect(corpo).toContain('em operação');
    expect(corpo).toContain('aguardando início');
    expect(corpo).toContain('encerradas');
  });

  test('mostra progresso em unidades e toneladas', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText('4.278 de 4.310 un · 9.500,5 de 9.605,0 t')).toBeVisible();
    await expect(page.getByText('faltam 32 un · 104,5 t')).toBeVisible();
  });

  test('uma aba inexistente cai em Agora', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/inexistente');
    await expect(page.getByRole('heading', { level: 2, name: 'Agora' })).toBeVisible();
  });

  test('filtra por Operador e volta a Todos os operadores', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await escolher(page, 'Operador', 'PORTMAC');
    await expect(page.getByText('1 navio · 1 operação')).toBeVisible();
    await expect(page.getByRole('button', { name: 'GREEN KOTKA', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ETHRA GOLD', exact: true })).toHaveCount(0);
    await escolher(page, 'Operador', 'MULTILIFT');
    await expect(page.getByText('3 navios · 3 operações')).toBeVisible();
    await escolher(page, 'Terminal', 'Praia Mole');
    await expect(page.getByText('Nenhuma operação corresponde aos filtros.')).toBeVisible();
    await escolher(page, 'Terminal', 'Todos os terminais');
    await escolher(page, 'Operador', 'Todos os operadores');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
  });

  test('mostra o texto hostil do operador só como texto na lista', async ({ page }) => {
    await preparar(page, criarAgoraMalicioso());
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: /^Operador/ }).click();
    await expect(page.getByRole('option', { name: '<script>alert(2)</script>', exact: true })).toBeVisible();
  });

  test('filtra por Terminal e mostra o estado vazio', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await escolher(page, 'Terminal', 'Praia Mole');
    await expect(page.getByText(/navios? · \d+ operações?/)).toBeVisible();
  });
});

test.describe('detalhe da operação', () => {
  test('abre ao clicar em qualquer ponto da linha e fecha ao clicar de novo', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    const botao = page.getByRole('button', { name: 'ETHRA GOLD', exact: true });
    await page.getByText('4.278 de 4.310 un · 9.500,5 de 9.605,0 t').click({ force: true });
    await expect(botao).toHaveAttribute('aria-expanded', 'true');
    await botao.click();
    await expect(botao).toHaveAttribute('aria-expanded', 'false');
  });

  test('abre com Enter e Espaço, mantém um por vez e fecha com Esc devolvendo o foco', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    const ethra = page.getByRole('button', { name: 'ETHRA GOLD', exact: true });
    const artemis = page.getByRole('button', { name: 'ARTEMIS', exact: true });
    await ethra.focus();
    await page.keyboard.press('Enter');
    await expect(ethra).toHaveAttribute('aria-expanded', 'true');
    await artemis.focus();
    await page.keyboard.press('Space');
    await expect(artemis).toHaveAttribute('aria-expanded', 'true');
    await expect(ethra).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Escape');
    await expect(artemis).toHaveAttribute('aria-expanded', 'false');
    await expect(artemis).toBeFocused();
  });

  test('mostra porões com total geral e produção por dia e turno', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'ETHRA GOLD');
    const detalhe = page.locator('.detalhe');
    await expect(detalhe.getByText('Total geral').first()).toBeVisible();
    await expect(detalhe.getByText('detalhe lido às')).toBeVisible();
    for (const hora of ['01h', '07h', '13h', '19h']) {
      await expect(detalhe.getByText(hora, { exact: true }).first()).toBeVisible();
    }
  });

  test('avisa detalhe ainda não lido', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'MAR DO SUL');
    await expect(page.getByText('detalhe ainda não lido')).toBeVisible();
  });
});

test.describe('detalhe no celular', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('abre em tela cheia com Voltar, foco no título e rolagem travada', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const botao = page.getByRole('button', { name: 'ETHRA GOLD', exact: true });
    await botao.click();
    const dialogo = page.getByRole('dialog', { name: /ETHRA GOLD/ });
    await expect(dialogo).toBeVisible();
    await expect(page.getByRole('heading', { level: 4, name: 'Detalhe de ETHRA GOLD' })).toBeFocused();
    const caixa = await dialogo.boundingBox();
    expect(caixa?.width).toBeGreaterThanOrEqual(389);
    expect(caixa?.height).toBeGreaterThanOrEqual(843);
    await expect(page.locator('body')).toHaveClass(/rolagem-travada/);
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    await dialogo.getByRole('button', { name: 'Voltar' }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(botao).toBeFocused();
    await expect(page.locator('body')).not.toHaveClass(/rolagem-travada/);
  });

  test('fecha com Esc e prende o Tab dentro do detalhe', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const botao = page.getByRole('button', { name: 'ETHRA GOLD', exact: true });
    await botao.click();
    const dialogo = page.getByRole('dialog');
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      expect(await dialogo.evaluate((no) => no.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialogo).toHaveCount(0);
    await expect(botao).toBeFocused();
  });
});

test.describe('sem rolagem horizontal', () => {
  for (const largura of [360, 1280]) {
    test(`lista e detalhes em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText(CONTAGEM)).toBeVisible();
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
      for (const navio of ['ETHRA GOLD', 'GREEN KOTKA', 'MAR DO SUL', 'ARTEMIS', 'NORDIC SEA']) {
        await abrirDetalhe(page, navio);
        expect(await semRolagemLateral(page), navio).toBeLessThanOrEqual(0);
        expect(await semEstouroNoDetalhe(page), navio).toEqual([]);
        await page.keyboard.press('Escape');
      }
    });

    test(`Acessos em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/acessos');
      await expect(page.getByRole('heading', { level: 2, name: 'Acessos' })).toBeVisible();
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('lista suspensa', () => {
  test('abre com foco na pesquisa, fecha com Escape e devolve o foco', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const botao = page.getByRole('button', { name: /^Terminal/ });
    await botao.click();
    await expect(page.getByRole('combobox', { name: 'Pesquisar em Terminal' })).toBeFocused();
    await expect(botao).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(botao).toBeFocused();
  });
});

test.describe('marca', () => {
  test('tem favicon de navio, logo branco no canto superior direito e nenhuma requisição externa', async ({ page }) => {
    const gravacao = await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveCount(1);
    await expect(page.locator('link[rel="icon"][type="image/png"]')).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    await expect(page).toHaveTitle('Painel do Porto de Vitória');
    const logo = page.locator('header svg.logo');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('aria-hidden', 'true');
    await expect(logo).toHaveCSS('color', 'rgb(255, 255, 255)');
    const caixaLogo = await logo.boundingBox();
    const caixaCabecalho = await page.locator('header').boundingBox();
    expect(caixaLogo).not.toBeNull();
    expect(caixaCabecalho).not.toBeNull();
    expect((caixaLogo?.x ?? 0) + (caixaLogo?.width ?? 0)).toBeGreaterThan(1280 - 280);
    expect(caixaLogo?.y ?? 999).toBeLessThan(80);
    const favicon = await page.request.get(await page.locator('link[rel="icon"][type="image/svg+xml"]').evaluate((l) => (l as HTMLLinkElement).href));
    expect(favicon.status()).toBe(200);
    const externas = gravacao.urls.filter((url) => !url.startsWith('data:') && new URL(url).origin !== new URL(page.url()).origin);
    expect(externas).toEqual([]);
  });
});

test.describe('responsivo', () => {
  for (const largura of [320, 768, 1920]) {
    test(`sem rolagem horizontal da página em ${String(largura)}px`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText(CONTAGEM)).toBeVisible();
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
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
  test('o build traz a CSP exata e o referrer', () => {
    const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8').replaceAll('&#39;', "'");
    expect(html).toContain(CSP_ESPERADA);
    expect(html).not.toContain('unsafe-inline');
    expect(html).not.toContain('unsafe-eval');
    expect(html).toContain('name="referrer" content="no-referrer"');
  });

  test('o build não publica mapas de código', () => {
    const arquivos = readdirSync(join(process.cwd(), 'dist', 'assets'));
    expect(arquivos.filter((nome) => nome.endsWith('.map'))).toEqual([]);
  });

  test('o JavaScript inicial fica abaixo de 500 kB', () => {
    const pasta = join(process.cwd(), 'dist', 'assets');
    const total = readdirSync(pasta)
      .filter((nome) => nome.endsWith('.js'))
      .reduce((soma, nome) => soma + statSync(join(pasta, nome)).size, 0);
    expect(total).toBeLessThan(500 * 1000);
  });

  test('só pede recursos da própria origem, sem violar a CSP', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'ETHRA GOLD');
    const origemPropria = new URL(page.url()).origin;
    const externas = gravacao.urls
      .filter((url) => !url.startsWith('data:') && !url.startsWith('blob:'))
      .filter((url) => new URL(url).origin !== origemPropria);
    expect(externas).toEqual([]);
    expect(gravacao.violacoesCsp).toEqual([]);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('só chama os caminhos fixos da API', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    expect(new Set(gravacao.chamadas)).toEqual(new Set(['GET /api/sessao', 'GET /api/agora']));
  });

  test('texto com HTML nos dados aparece como texto e não executa', async ({ page }) => {
    const gravacao = await preparar(page, criarAgoraMalicioso());
    let dialogo = false;
    page.on('dialog', (d) => {
      dialogo = true;
      void d.dismiss();
    });
    await abrir(page, '#/agora');
    await expect(page.getByRole('list', { name: 'Operações por navio' }).getByText(CARGA_HTML).first()).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    expect(await page.locator('main script').count()).toBe(0);
    expect(dialogo).toBe(false);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('links externos têm noopener e noreferrer', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const links = page.locator('a[target="_blank"]');
    for (const rel of await links.evaluateAll((elementos) => elementos.map((e) => e.getAttribute('rel') ?? ''))) {
      expect(rel).toContain('noopener');
      expect(rel).toContain('noreferrer');
    }
  });
});

test.describe('estados', () => {
  test('mostra erro com botão de repetir quando os dados não carregam', async ({ page }) => {
    await preparar(page, criarAgora(), { respostas: { 'GET /api/agora': (rota) => rota.fulfill({ status: 500, body: 'erro' }) } });
    await abrir(page, '#/agora');
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('mostra a mensagem do 503 sem dados', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: { 'GET /api/agora': (rota) => erro(rota, 503, 'sem_dados', 'Ainda não há dados. Tente em alguns minutos.') },
    });
    await abrir(page, '#/agora');
    await expect(page.getByText('Ainda não há dados. Tente em alguns minutos.')).toBeVisible();
  });

  test('rejeita dados de versão diferente de 3', async ({ page }) => {
    await preparar(page, { ...criarAgora(), versao: 2 });
    await abrir(page, '#/agora');
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('mostra o horário de Brasília no rodapé', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByRole('contentinfo')).toContainText('10/12/2026 20:40');
  });
});

test.describe('Atualizar', () => {
  test('busca os dados de novo e anuncia o retorno', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(page.locator('.faixa-retorno')).toContainText('Dados atualizados em');
    await expect(page.getByRole('button', { name: 'Atualizar', exact: true })).toBeEnabled();
    expect(gravacao.chamadas.filter((c) => c === 'GET /api/agora')).toHaveLength(2);
  });

  test('em erro mostra a mensagem e mantém os dados na tela', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: {
        'GET /api/agora': async (rota, numero) => {
          if (numero > 1) {
            await rota.fulfill({ status: 500, body: 'erro' });
            return;
          }
          await json(rota, 200, criarAgora());
        },
      },
    });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(page.locator('.faixa-retorno')).toHaveText('Falha ao atualizar');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
  });
});

test.describe('faixa de atualização com motivo', () => {
  test('mostra o motivo, as tentativas seguidas e o horário verificado', async ({ page }) => {
    await preparar(page, FONTE_FALHANDO);
    await abrir(page, '#/agora');
    await expect(
      page.getByText('o acesso ao SCE expirou e o novo login não entrou (5 tentativas seguidas).', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('verificado às 20:42')).toBeVisible();
  });

  test('resposta sem os campos novos segue sem erro e sem aviso', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
    await expect(page.getByText(/não foi atualizada/)).toHaveCount(0);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('motivo desconhecido mostra erro interno na coleta', async ({ page }) => {
    await preparar(page, { ...FONTE_FALHANDO, motivo: 'qualquer_coisa', falhas_seguidas: 1 });
    await abrir(page, '#/agora');
    await expect(page.getByText('erro interno na coleta', { exact: false })).toBeVisible();
  });
});

test.describe('Coleta', () => {
  test('usuário comum não vê a aba e o endereço direto cai em Agora sem chamar a API', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/coleta');
    await expect(page.getByRole('link', { name: 'Coleta' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Agora' })).toBeVisible();
    expect(gravacao.chamadas).not.toContain('GET /api/saude');
  });

  test('administrador vê a aba ao lado de Acessos, os cartões e a tabela', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true });
    await abrir(page, '#/agora');
    const abas = await page.getByRole('navigation', { name: 'Telas' }).getByRole('link').allTextContents();
    expect(abas).toEqual(['Agora', 'Fila', 'Acessos', 'Coleta']);
    await page.getByRole('link', { name: 'Coleta' }).click();
    const tabela = page.getByRole('table', { name: 'Execuções da coleta' });
    await expect(tabela).toBeVisible();
    await expect(tabela.getByRole('columnheader')).toHaveCount(9);
    await expect(tabela.getByText('Falhou').first()).toBeVisible();
    await expect(page.getByRole('list', { name: 'Situação da coleta' })).toContainText('Sessão do SCE');
  });

  test('o filtro Só falhas esconde as execuções boas', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true });
    await abrir(page, '#/coleta');
    const tabela = page.getByRole('table', { name: 'Execuções da coleta' });
    await expect(tabela.getByRole('row')).toHaveCount(7);
    await page.getByRole('checkbox', { name: 'Só falhas' }).check();
    await expect(tabela.getByRole('row')).toHaveCount(4);
    await expect(tabela.getByRole('cell', { name: 'Ok', exact: true })).toHaveCount(0);
  });

  test('403 mostra Acesso restrito e esconde a aba', async ({ page }) => {
    await preparar(page, criarAgora(), {
      admin: true,
      respostas: { 'GET /api/saude': (rota) => erro(rota, 403, 'proibido', 'Acesso restrito.') },
    });
    await abrir(page, '#/coleta');
    await expect(page.getByRole('alert')).toContainText('Acesso restrito.');
    await expect(page.getByRole('link', { name: 'Coleta' })).toHaveCount(0);
  });

  test('401 volta ao login com aviso de sessão expirada', async ({ page }) => {
    await preparar(page, criarAgora(), {
      admin: true,
      respostas: { 'GET /api/saude': (rota) => erro(rota, 401, 'nao_autenticado', 'Sessão inválida.') },
    });
    await abrir(page, '#/coleta');
    await expect(page.getByText('Sua sessão expirou. Entre de novo.')).toBeVisible();
  });

  test('texto com HTML nos motivos aparece como texto e nada é executado', async ({ page }) => {
    const saude = {
      ...criarSaude(),
      execucoes: [{ ...(criarSaude()['execucoes'] as Record<string, unknown>[])[0], id: CARGA_HTML, motivo: CARGA_HTML, etapa: CARGA_HTML }],
    };
    const gravacao = await preparar(page, criarAgora(), { admin: true, saude });
    await abrir(page, '#/coleta');
    await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    expect(gravacao.errosPagina).toEqual([]);
    expect(gravacao.violacoesCsp).toEqual([]);
  });

  test('a busca automática segue o relógio: 60 s com a aba visível', async ({ page }) => {
    await page.clock.install({ time: new Date(AGORA_ISO) });
    const gravacao = await preparar(page, criarAgora(), { admin: true });
    await abrir(page, '#/coleta');
    await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
    const antes = gravacao.chamadas.filter((c) => c === 'GET /api/saude').length;
    await page.clock.runFor(61_000);
    await expect.poll(() => gravacao.chamadas.filter((c) => c === 'GET /api/saude').length).toBeGreaterThan(antes);
  });

  for (const largura of LARGURAS_AXE) {
    test(`sem violações e sem rolagem da página em Coleta em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/coleta');
      await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });

    test(`foco visível nos controles de Coleta em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/coleta');
      const caixa = page.getByRole('checkbox', { name: 'Só falhas' });
      await caixa.focus();
      const contorno = await caixa.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(contorno).not.toBe('none');
    });
  }
});

test.describe('Coleta com campos nulos e Agora sem dados com motivo', () => {
  test('a aba Coleta abre com cartões nulos, oculta a execução ruim e avisa', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true, saude: saudeComCartoesNulos() });
    await abrir(page, '#/coleta');
    const tabela = page.getByRole('table', { name: 'Execuções da coleta' });
    await expect(tabela).toBeVisible();
    await expect(tabela.getByRole('row')).toHaveCount(4);
    await expect(page.getByText('1 execução com formato inesperado foi ocultada.')).toBeVisible();
    await expect(tabela.getByRole('row').nth(1).getByRole('cell').nth(6)).toHaveText('—');
  });

  test('Agora em 503 mostra o título e a última tentativa com o motivo', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: { 'GET /api/agora': (rota) => json(rota, 503, SEM_DADOS_COM_MOTIVO) },
    });
    await abrir(page, '#/agora');
    await expect(page.getByText('Ainda não há dados. Tente em alguns minutos.')).toBeVisible();
    await expect(
      page.getByText('Última tentativa às 10:05: o SCE recusou o login (12 tentativas seguidas).'),
    ).toBeVisible();
  });

  test('Agora em 503 sem os campos novos mostra só o título', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: { 'GET /api/agora': (rota) => erro(rota, 503, 'sem_dados', 'Ainda não há dados. Tente em alguns minutos.') },
    });
    await abrir(page, '#/agora');
    await expect(page.getByText('Ainda não há dados. Tente em alguns minutos.')).toBeVisible();
    await expect(page.getByText(/Última tentativa/)).toHaveCount(0);
  });

  for (const largura of LARGURAS_AXE) {
    test(`Coleta com cartões nulos sem violações e sem rolagem em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true, saude: saudeComCartoesNulos() });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/coleta');
      await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });

    test(`Agora em 503 com motivo sem violações e sem rolagem em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        respostas: { 'GET /api/agora': (rota) => json(rota, 503, SEM_DADOS_COM_MOTIVO) },
      });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/agora');
      await expect(page.getByText(/Última tentativa às 10:05/)).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('capturas', () => {
  test.skip(CAPTURAS === undefined, 'defina CAPTURAS_DIR para gerar as capturas');
  const arquivo = (nome: string): string => join(CAPTURAS ?? '.', nome);

  test('captura da lista no desktop', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
    await page.screenshot({ path: arquivo('captura-lista-desktop.png'), fullPage: true });
  });

  test('captura do detalhe de volume com porões no desktop', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'ETHRA GOLD');
    await page.screenshot({ path: arquivo('captura-detalhe-volume-desktop.png'), fullPage: true });
  });

  test('captura do detalhe de contêiner no desktop', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'GREEN KOTKA');
    await page.screenshot({ path: arquivo('captura-detalhe-conteiner-desktop.png'), fullPage: true });
  });

  test('captura da faixa com falha no desktop', async ({ page }) => {
    await preparar(page, FONTE_FALHANDO);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await expect(page.getByText(/não foi atualizada/)).toBeVisible();
    await page.screenshot({ path: arquivo('captura-faixa-falha-desktop.png'), fullPage: true });
  });

  test('captura da faixa com falha no celular', async ({ page }) => {
    await preparar(page, FONTE_FALHANDO);
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, '#/agora');
    await expect(page.getByText(/não foi atualizada/)).toBeVisible();
    await page.screenshot({ path: arquivo('captura-faixa-falha-celular.png'), fullPage: true });
  });

  test('captura da aba Coleta no desktop', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/coleta');
    await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
    await page.screenshot({ path: arquivo('captura-coleta-desktop.png'), fullPage: true });
  });

  test('captura da aba Coleta no celular', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, '#/coleta');
    await expect(page.getByRole('table', { name: 'Execuções da coleta' })).toBeVisible();
    await page.screenshot({ path: arquivo('captura-coleta-celular.png'), fullPage: true });
  });

  for (const [nome, largura, altura] of [
    ['desktop', 1280, 900],
    ['celular', 390, 844],
  ] as const) {
    test(`captura da Coleta com cartões nulos no ${nome}`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true, saude: saudeComCartoesNulos() });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/coleta');
      await expect(page.getByText('1 execução com formato inesperado foi ocultada.')).toBeVisible();
      await page.screenshot({ path: arquivo(`captura-coleta-nulos-${nome}.png`), fullPage: true });
    });

    test(`captura do Agora em 503 com motivo no ${nome}`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        respostas: { 'GET /api/agora': (rota) => json(rota, 503, SEM_DADOS_COM_MOTIVO) },
      });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await expect(page.getByText(/Última tentativa às 10:05/)).toBeVisible();
      await page.screenshot({ path: arquivo(`captura-agora-503-${nome}.png`), fullPage: true });
    });
  }

  test('captura da lista no celular', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, '#/agora');
    await expect(page.getByText(CONTAGEM)).toBeVisible();
    await page.screenshot({ path: arquivo('captura-lista-celular.png'), fullPage: true });
  });

  for (const [nome, largura, altura] of [
    ['desktop', 1280, 900],
    ['celular', 390, 844],
  ] as const) {
    test(`captura da lista do Operador aberta no ${nome}`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await page.getByRole('button', { name: /^Operador/ }).click();
      await expect(page.getByRole('combobox', { name: 'Pesquisar em Operador' })).toBeFocused();
      await page.screenshot({ path: arquivo(`captura-operador-lista-${nome}.png`) });
    });

    test(`captura com operador filtrado no ${nome}`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await escolher(page, 'Operador', 'MULTILIFT');
      await expect(page.getByText('3 navios · 3 operações')).toBeVisible();
      await page.screenshot({ path: arquivo(`captura-operador-filtrado-${nome}.png`), fullPage: true });
    });
  }

  test('captura do detalhe no celular', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, '#/agora');
    await abrirDetalhe(page, 'ETHRA GOLD');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: arquivo('captura-detalhe-celular.png') });
  });
});

test.describe('login', () => {
  for (const largura of LARGURAS_AXE) {
    test(`sem violações sérias nem rolagem horizontal na tela de login em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { logado: false });
      await page.setViewportSize({ width: largura, height: 800 });
      await abrir(page, '#/agora');
      await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(estouro).toBeLessThanOrEqual(0);
    });
  }

  test('sem sessão mostra o login e não pede os dados', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), { logado: false });
    await abrir(page, '#/agora');
    await expect(page.getByLabel('Usuário')).toBeFocused();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    expect(gravacao.chamadas).not.toContain('GET /api/agora');
  });

  test('entra só pelo teclado e a senha nunca aparece na URL', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), { logado: false });
    await abrir(page, '#/agora');
    await page.keyboard.type(USUARIO_FICTICIO);
    await page.keyboard.press('Tab');
    await page.keyboard.type(SENHA_FICTICIA);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Agora' })).toBeVisible();
    expect(page.url()).not.toContain(SENHA_FICTICIA);
    expect(gravacao.urls.some((url) => url.includes(SENHA_FICTICIA))).toBe(false);
    expect(await page.evaluate(() => JSON.stringify(Object.entries(window.localStorage)))).not.toContain(SENHA_FICTICIA);
    expect(await page.evaluate(() => JSON.stringify(Object.entries(window.sessionStorage)))).not.toContain(SENHA_FICTICIA);
  });

  test('mostrar senha alterna o tipo do campo e a senha é limpa depois do envio', async ({ page }) => {
    await preparar(page, criarAgora(), {
      logado: false,
      respostas: { 'POST /api/login': (rota) => erro(rota, 401, 'credenciais_invalidas', 'Usuário ou senha inválidos.') },
    });
    await abrir(page, '#/agora');
    const campo = page.getByLabel('Senha', { exact: true });
    await expect(campo).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(campo).toHaveAttribute('type', 'text');
    await entrar(page);
    await expect(page.getByRole('alert')).toContainText('Usuário ou senha inválidos.');
    await expect(campo).toHaveValue('');
    await expect(campo).toHaveAttribute('type', 'password');
    expect(page.url()).not.toContain(SENHA_FICTICIA);
  });

  for (const caso of [
    { status: 401, codigo: 'credenciais_invalidas', texto: 'Usuário ou senha inválidos.' },
    { status: 429, codigo: 'muitas_tentativas', texto: 'Muitas tentativas. Tente de novo em 15 minutos.' },
    { status: 400, codigo: 'requisicao_invalida', texto: 'Informe usuário e senha.' },
  ]) {
    test(`mostra a mensagem de ${String(caso.status)} sem sair da tela`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        logado: false,
        respostas: { 'POST /api/login': (rota) => erro(rota, caso.status, caso.codigo, caso.texto) },
      });
      await abrir(page, '#/agora');
      await entrar(page);
      await expect(page.getByRole('alert')).toContainText(caso.texto);
      await expect(page.getByLabel('Usuário')).toBeFocused();
      expect(page.url()).not.toContain('senha');
    });
  }

  test('sessão expirada durante o uso volta ao login com aviso', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), {
      respostas: {
        'GET /api/agora': async (rota, numero) => {
          if (numero > 1) {
            await erro(rota, 401, 'nao_autenticado', 'Sessão inválida.');
            return;
          }
          await json(rota, 200, criarAgora());
        },
      },
    });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await expect(page.getByRole('alert')).toContainText('Sua sessão expirou. Entre de novo.');
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Navios por situação' })).toHaveCount(0);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('Sair volta ao login e esvazia a tela', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText(USUARIO_FICTICIO)).toBeVisible();
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
    expect(gravacao.chamadas).toContain('POST /api/logout');
  });
});

test.describe('Acessos', () => {
  test('usuário comum não vê a aba e o endereço direto cai em Agora sem chamar a API', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/acessos');
    await expect(page.getByRole('link', { name: 'Acessos' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Agora' })).toBeVisible();
    expect(gravacao.chamadas).not.toContain('GET /api/acessos');
  });

  test('administrador vê a aba e a tabela de acessos', async ({ page }) => {
    await preparar(page, criarAgora(), { admin: true });
    await abrir(page, '#/agora');
    await page.getByRole('link', { name: 'Acessos' }).click();
    const tabela = page.getByRole('table', { name: 'Acessos ao painel' });
    await expect(tabela).toBeVisible();
    await expect(page.getByText('4 registros')).toBeVisible();
    await expect(tabela.getByText('Bloqueado')).toBeVisible();
    await expect(tabela.getByText('198.51.100.7')).toBeVisible();
  });

  for (const largura of LARGURAS_AXE) {
    test(`sem violações sérias nem rolagem da página em Acessos em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/acessos');
      await expect(page.getByRole('table', { name: 'Acessos ao painel' })).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(estouro).toBeLessThanOrEqual(0);
    });
  }

  test('o período vem da lista fixa e muda o pedido', async ({ page }) => {
    const pedidos: string[] = [];
    await preparar(page, criarAgora(), {
      admin: true,
      respostas: {
        'GET /api/acessos': async (rota) => {
          pedidos.push(new URL(rota.request().url()).search);
          await json(rota, 200, { acessos: criarAcessos() });
        },
      },
    });
    await abrir(page, '#/acessos');
    await escolher(page, 'Período', 'Últimos 30 dias');
    await expect.poll(() => pedidos).toContain('?dias=30');
    expect(pedidos.every((q) => ['?dias=7', '?dias=30', '?dias=90'].includes(q))).toBe(true);
  });

  test('mostra a mensagem de acesso restrito quando a API responde 403', async ({ page }) => {
    await preparar(page, criarAgora(), {
      admin: true,
      respostas: { 'GET /api/acessos': (rota) => erro(rota, 403, 'proibido', 'Acesso restrito.') },
    });
    await abrir(page, '#/acessos');
    await expect(page.getByRole('alert')).toContainText('Acesso restrito.');
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('texto com HTML nos acessos aparece como texto', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), {
      admin: true,
      acessos: [{ em: '2026-12-09T13:00:00-03:00', usuario: CARGA_HTML, ip: '192.0.2.10', navegador: CARGA_HTML, resultado: 'entrou' }],
    });
    await abrir(page, '#/acessos');
    await expect(page.getByRole('table', { name: 'Acessos ao painel' }).getByText(CARGA_HTML).first()).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('admin sai e outro usuário comum entra na mesma aba sem ver Acessos', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), { admin: true });
    await abrir(page, '#/acessos');
    await expect(page.getByRole('table', { name: 'Acessos ao painel' })).toBeVisible();
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
    gravacao.admin = false;
    await entrar(page, 'comum.exemplo');
    await expect(page.getByRole('heading', { level: 2, name: 'Agora' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Acessos' })).toHaveCount(0);
    await expect(page.getByRole('table', { name: 'Acessos ao painel' })).toHaveCount(0);
    await expect(page.getByText('198.51.100.7')).toHaveCount(0);
  });
});

test.describe('aba Fila', () => {
  test('aparece para quem não é admin e mostra as duas seções com as colunas do contrato', async ({ page }) => {
    const gravacao = await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await expect(page.getByRole('navigation', { name: 'Telas' }).getByRole('link')).toHaveText(['Agora', 'Fila']);
    await page.getByRole('link', { name: 'Fila' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Fila' })).toBeVisible();
    await expect(page.getByText('Fila da Vports recebida às 20:30')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Na barra, aguardando atracação' })).toBeVisible();
    const barra = page.getByRole('list', { name: 'Navios na barra com horas de espera' });
    await expect(barra.getByRole('button')).toHaveText(['ESTRELA DO SUL', 'MAR DO NORTE']);
    await expect(barra.locator('li').first()).toContainText('24 h');
    await expect(page.locator('.lista-cabecalho').first()).toHaveText(
      'NavioAgênciaOperadorChegou à barraEsperaSituaçãoTerminalCarga',
    );
    await expect(page.getByRole('heading', { level: 3, name: 'Todas as chegadas previstas' })).toBeVisible();
    await expect(page.locator('.lista-cabecalho').nth(1)).toHaveText('NavioAgênciaOperadorChegada previstaSituaçãoTerminalCarga');
    expect(gravacao.chamadas.filter((c) => c === 'GET /api/fila').length).toBeGreaterThan(0);
    expect(gravacao.violacoesCsp).toEqual([]);
  });

  test('troca o período e guarda a escolha ao recarregar', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/fila');
    await expect(page.getByRole('list', { name: 'Todos os navios esperados' }).getByRole('button')).toHaveCount(4);
    await escolher(page, 'Período', 'Próximos 15 dias');
    await expect(page.getByRole('list', { name: 'Navios esperados nos próximos 15 dias' }).getByRole('button')).toHaveText([
      'ONDA ALTA',
      'VENTO LESTE',
    ]);
    await page.reload();
    await expect(page.getByRole('heading', { level: 3, name: 'Chegadas previstas nos próximos 15 dias' })).toBeVisible();
  });

  test('mostra até quando há previsões e avisa quando o período passa disso', async ({ page }) => {
    await preparar(page, criarAgora(), { fila: { ...criarFila(), navios: [navioFila({ eta: '2026-12-20T08:00:00-03:00' })] } });
    await abrir(page, '#/fila');
    await expect(page.getByText('Previsões disponíveis até 20/12 (9 dias).')).toBeVisible();
    await escolher(page, 'Período', 'Próximos 15 dias');
    await expect(page.getByText('As previsões vão só até 20/12, antes do fim do período escolhido.')).toBeVisible();
  });

  test('filtra por operador e terminal nas duas seções', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/fila');
    await expect(page.getByText('6 navios', { exact: true })).toBeVisible();
    await escolher(page, 'Operador', 'OPERADOR DOIS');
    await expect(page.getByText('2 navios', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Navios na barra com horas de espera' }).getByRole('button')).toHaveText(['ESTRELA DO SUL']);
    await escolher(page, 'Terminal', 'Praia Mole');
    await expect(page.getByRole('list', { name: 'Todos os navios esperados' }).getByRole('button')).toHaveText(['VENTO LESTE']);
    await escolher(page, 'Terminal', 'Todos os terminais');
    await escolher(page, 'Operador', 'Todos os operadores');
    await expect(page.getByText('6 navios', { exact: true })).toBeVisible();
  });

  test('o detalhe abre por teclado e mostra os dados e todas as cargas', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/fila');
    const botao = page.getByRole('button', { name: 'VENTO LESTE', exact: true });
    await botao.focus();
    await page.keyboard.press('Enter');
    await expect(botao).toHaveAttribute('aria-expanded', 'true');
    const detalhe = page.getByRole('region', { name: 'Detalhe de VENTO LESTE' });
    await expect(detalhe).toContainText('Panamá');
    await expect(detalhe).toContainText('199 m');
    await expect(detalhe).toContainText('1004');
    await expect(detalhe).toContainText('CELULOSE');
    await expect(detalhe).toContainText('SOJA · GRANEL · 500 t');
    await page.keyboard.press('Escape');
    await expect(botao).toHaveAttribute('aria-expanded', 'false');
  });

  test('avisa quando a fila está desatualizada e quando uma fonte falhou', async ({ page }) => {
    await preparar(page, criarAgora(), {
      fila: { ...criarFila(), desatualizada: true, fontes: { barra: 'ok', esperados: 'ok', lineup: 'falhou' } },
    });
    await abrir(page, '#/fila');
    await expect(page.getByText('A fila não é atualizada há mais de 90 minutos.')).toBeVisible();
    await expect(page.getByText('Parte da fila pode estar desatualizada (Vports: line-up).')).toBeVisible();
  });

  test('503 mostra a mensagem da API', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: {
        'GET /api/fila': (rota) => erro(rota, 503, 'sem_dados', 'A fila ainda não foi recebida. Tente em alguns minutos.'),
      },
    });
    await abrir(page, '#/fila');
    await expect(page.getByText('A fila ainda não foi recebida. Tente em alguns minutos.')).toBeVisible();
  });

  test('401 leva ao login com aviso de sessão expirada', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: { 'GET /api/fila': (rota) => erro(rota, 401, 'nao_autenticado', 'Sessão inválida.') },
    });
    await abrir(page, '#/fila');
    await expect(page.getByText('Sua sessão expirou. Entre de novo.')).toBeVisible();
  });

  test('busca de novo a cada 5 minutos', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/fila');
    await expect(page.getByRole('list', { name: 'Navios na barra com horas de espera' })).toBeVisible();
    const antes = gravacao.chamadas.filter((c) => c === 'GET /api/fila').length;
    await page.clock.runFor(5 * 60 * 1000 + 1000);
    await expect.poll(() => gravacao.chamadas.filter((c) => c === 'GET /api/fila').length).toBeGreaterThan(antes);
  });

  test('textos hostis da API aparecem só como texto', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), {
      fila: {
        ...criarFila(),
        navios: [navioFila({ navio: CARGA_HTML, agencia: CARGA_HTML, operador: CARGA_HTML, cargas: [{ operacao: null, mercadoria: CARGA_HTML }] })],
      },
    });
    await abrir(page, '#/fila');
    await expect(page.getByRole('button', { name: CARGA_HTML, exact: true })).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('a 360 px não rola de lado e mostra cartões no lugar das colunas', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await abrir(page, '#/fila');
    await expect(page.getByRole('list', { name: 'Navios na barra com horas de espera' })).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
    await expect(page.locator('.lista-cabecalho').first()).toBeHidden();
    await page.getByRole('button', { name: 'VENTO LESTE', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Detalhe de VENTO LESTE' })).toBeVisible();
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
  });

  for (const largura of LARGURAS_AXE) {
    test(`sem violações com aviso e detalhe aberto em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        fila: { ...criarFila(), desatualizada: true, fontes: { barra: 'ok', esperados: 'falhou', lineup: 'ok' } },
      });
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/fila');
      await expect(page.getByText('A fila não é atualizada há mais de 90 minutos.')).toBeVisible();
      expect(await semViolacoes(page)).toEqual([]);
      expect(await semRolagemLateral(page)).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'VENTO LESTE', exact: true }).click();
      await expect(page.getByRole('button', { name: 'VENTO LESTE', exact: true })).toHaveAttribute('aria-expanded', 'true');
      expect(await semViolacoes(page)).toEqual([]);
    });
  }
});

test.describe('capturas da aba Fila', () => {
  test.skip(CAPTURAS === undefined, 'defina CAPTURAS_DIR para gerar as capturas');
  const arquivo = (nome: string): string => join(CAPTURAS ?? '.', nome);
  const aviso = { desatualizada: true, fontes: { barra: 'ok', esperados: 'ok', lineup: 'falhou' } };

  test('captura da Fila no desktop com detalhe aberto e aviso', async ({ page }) => {
    await preparar(page, criarAgora(), { fila: { ...criarFila(), ...aviso } });
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/fila');
    await page.getByRole('button', { name: 'VENTO LESTE', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Detalhe de VENTO LESTE' })).toBeVisible();
    await page.screenshot({ path: arquivo('captura-fila-desktop.png'), fullPage: true });
  });

  test('captura da Fila no celular com aviso', async ({ page }) => {
    await preparar(page, criarAgora(), { fila: { ...criarFila(), ...aviso } });
    await page.setViewportSize({ width: 360, height: 800 });
    await abrir(page, '#/fila');
    await expect(page.getByText('A fila não é atualizada há mais de 90 minutos.')).toBeVisible();
    await page.screenshot({ path: arquivo('captura-fila-celular.png'), fullPage: true });
  });

  test('captura do detalhe da Fila no celular', async ({ page }) => {
    await preparar(page, criarAgora(), { fila: { ...criarFila(), ...aviso } });
    await page.setViewportSize({ width: 360, height: 800 });
    await abrir(page, '#/fila');
    await page.getByRole('button', { name: 'VENTO LESTE', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Detalhe de VENTO LESTE' })).toBeVisible();
    await page.screenshot({ path: arquivo('captura-fila-detalhe-celular.png') });
  });
});
