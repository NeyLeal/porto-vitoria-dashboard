import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGORA_ISO,
  CARGA_HTML,
  criarAcessos,
  criarAgora,
  criarAgoraComHorizontes,
  criarAgoraComMovimentacao,
  criarAgoraComProgressos,
  criarAgoraComVerificacao,
  criarAgoraMalicioso,
  criarSessao,
  SENHA_FICTICIA,
  USUARIO_FICTICIO,
} from '../fixtures/dados';

const TELAS = [
  { hash: '#/agora', titulo: 'Agora' },
  { hash: '#/fila', titulo: 'Fila' },
];

const CSP_ESPERADA =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

type Resposta = (rota: Route, numero: number) => Promise<void>;

interface Opcoes {
  admin?: boolean;
  logado?: boolean;
  acessos?: unknown;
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


test.describe('acessibilidade', () => {
  for (const largura of LARGURAS_AXE) {
    for (const tela of TELAS) {
      test(`sem violações sérias na tela ${tela.titulo} em ${String(largura)}px`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: 900 });
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const graves = resultado.violations;
        expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }

  for (const largura of LARGURAS_AXE) {
    for (const tela of TELAS) {
      test(`sem violações sérias na tela ${tela.titulo} em ${String(largura)}px com a lista aberta`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: 900 });
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        await page.getByRole('button', { name: /^Empresa/ }).click();
        await expect(page.getByRole('combobox', { name: 'Pesquisar em Empresa' })).toBeFocused();
        const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const graves = resultado.violations;
        expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }

  test('sem violações sérias com o aviso de coleta atrasada e a dica aberta', async ({ page }) => {
    await preparar(page, criarAgoraComVerificacao('2026-12-09T11:00:00-03:00'));
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'O que é Operador portuário' }).first().click();
    await expect(page.getByText('Coleta atrasada')).toBeVisible();
    const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    const graves = resultado.violations;
    expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test.describe('faixa de atualização', () => {
  test('mostra a hora verificada e o botão em todas as telas', async ({ page }) => {
    await preparar(page, criarAgoraComVerificacao());
    for (const tela of TELAS) {
      await abrir(page, tela.hash);
      await expect(page.getByRole('region', { name: 'Atualização dos dados' }).getByRole('status').first()).toContainText('Dados verificados às 13:50');
      await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeVisible();
    }
  });

  test('destaca a coleta atrasada com texto visível', async ({ page }) => {
    await preparar(page, criarAgoraComVerificacao('2026-12-09T11:00:00-03:00'));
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
    await page.getByRole('button', { name: /^Terminal/ }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('combobox', { name: 'Pesquisar em Terminal' })).toBeFocused();
    await page.keyboard.type('tvv');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^Terminal/ })).toBeFocused();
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
    await page.getByRole('button', { name: /^Empresa/ }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('multilift logistica');
    await page.keyboard.press('Enter');
    await expect(page.getByText('1 navio na lista')).toBeVisible();
  });
});

test.describe('lista suspensa', () => {
  test('abre com foco na pesquisa, filtra, fecha com Escape e devolve o foco', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const botao = page.getByRole('button', { name: /^Empresa/ });
    await botao.click();
    const pesquisa = page.getByRole('combobox', { name: 'Pesquisar em Empresa' });
    await expect(pesquisa).toBeFocused();
    await expect(botao).toHaveAttribute('aria-expanded', 'true');
    await pesquisa.fill('multilift');
    await expect(page.getByRole('option')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(botao).toBeFocused();
  });

  test('fecha ao clicar fora', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: /^Terminal/ }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.getByRole('heading', { level: 2, name: 'Agora' }).click();
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });

  test('o filtro Empresa não tem campo de texto nem texto de ajuda', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByText('Busca por agência ou operador')).toHaveCount(0);
    await expect(page.locator('input')).toHaveCount(0);
    await escolher(page, 'Empresa', 'MULTILIFT LOGÍSTICA LTDA');
    await expect(page.getByText('1 navio na lista')).toBeVisible();
  });
});

test.describe('tabelas', () => {
  test('têm estilos de leitura: centralização vertical, cabeçalho fixo e números alinhados', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    const tabela = page.getByRole('table', { name: 'Navios por situação' });
    const cabecalho = tabela.getByRole('columnheader', { name: 'Navio' });
    await expect(cabecalho).toHaveCSS('position', 'sticky');
    await expect(cabecalho).toHaveCSS('vertical-align', 'middle');
    await expect(cabecalho).toHaveCSS('white-space', 'nowrap');
    await expect(cabecalho).toHaveCSS('font-weight', '600');
    const celula = tabela.getByRole('cell').first();
    await expect(celula).toHaveCSS('vertical-align', 'middle');
    const previsao = tabela.getByRole('row').nth(1).getByRole('cell').last();
    await expect(previsao).toHaveCSS('font-variant-numeric', 'tabular-nums');
    await expect(previsao).toHaveCSS('text-align', 'right');
    await expect(tabela.getByRole('columnheader', { name: 'Operador' })).toBeVisible();
  });

  test('nomes longos ficam em até duas linhas com o nome completo no title', async ({ page }) => {
    const nome = 'MULTILIFT OPERADOR PORTUÁRIO LTDA COM UM NOME MUITO LONGO QUE PRECISA QUEBRAR EM VARIAS LINHAS DA TABELA DO PAINEL';
    const agora = criarAgora();
    (agora['navios'] as Record<string, unknown>[])[0]!['operador'] = nome;
    await preparar(page, agora);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    const texto = page.getByRole('table', { name: 'Navios por situação' }).getByTitle(nome);
    await expect(texto).toHaveCSS('overflow', 'hidden');
    const caixa = await texto.boundingBox();
    expect(caixa?.height ?? 0).toBeLessThanOrEqual(2 * 24 + 2);
    expect(caixa?.width ?? 0).toBeLessThanOrEqual(16 * 16 + 1);
  });

  test('em 390px a tabela rola dentro do próprio quadro e a página não rola', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 390, height: 800 });
    for (const tela of TELAS) {
      await abrir(page, tela.hash);
      await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
      const medidas = await page.evaluate(() => ({
        pagina: document.documentElement.scrollWidth,
        janela: window.innerWidth,
        quadro: [...document.querySelectorAll('.tabela-rolagem')].some((q) => q.scrollWidth > q.clientWidth),
      }));
      expect(medidas.pagina, tela.titulo).toBe(medidas.janela);
      expect(medidas.quadro, tela.titulo).toBe(true);
    }
  });

  test('mostra a situação como etiqueta com texto e o progresso como barra com porcentagem', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    const tabela = page.getByRole('table', { name: 'Navios por situação' });
    await expect(tabela.locator('.etiqueta').first()).toBeVisible();
    expect(await tabela.locator('.etiqueta').first().innerText()).not.toBe('');
    expect(await tabela.getByRole('progressbar').count()).toBeGreaterThan(0);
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

test.describe('progresso com quantidades', () => {
  const TELAS_QUANTIDADES = [
    { hash: '#/agora', tabela: 'Navios por situação' },
  ];
  for (const tela of TELAS_QUANTIDADES) {
    test(`mostra barra, quantidades e o que falta em ${tela.hash.slice(2)}`, async ({ page }) => {
      await preparar(page, criarAgoraComMovimentacao());
      await abrir(page, tela.hash);
      const tabela = page.getByRole('table', { name: tela.tabela });
      const celula = tabela.locator('.progresso-celula').filter({ hasText: '7.590 de 9.664 t' });
      await expect(celula).toBeVisible();
      await expect(celula.locator('.progresso-texto')).toHaveText('78,5%');
      await expect(celula.getByText('Faltam 2.074 t')).toBeVisible();
      const caixas = await celula.locator('.progresso, .progresso-linha').evaluateAll((nos) =>
        nos.map((no) => {
          const caixa = no.getBoundingClientRect();
          return { topo: caixa.top, direita: caixa.right };
        }),
      );
      expect(caixas).toHaveLength(3);
      expect(caixas[0]?.topo ?? 0).toBeLessThan(caixas[1]?.topo ?? 0);
      expect(caixas[1]?.topo ?? 0).toBeLessThan(caixas[2]?.topo ?? 0);
      for (const caixa of caixas) {
        expect(Math.abs(caixa.direita - (caixas[0]?.direita ?? 0))).toBeLessThanOrEqual(0.5);
      }
      await expect(tabela.getByText('Concluído').first()).toBeVisible();
      const alturaBarra = await celula.locator('progress').evaluate((barra) => barra.getBoundingClientRect().height);
      expect(alturaBarra).toBeGreaterThanOrEqual(8);
      expect(alturaBarra).toBeLessThanOrEqual(10);
    });
  }

  test('abre e fecha a lista de cargas pelo teclado', async ({ page }) => {
    await preparar(page, criarAgoraComMovimentacao());
    await abrir(page, '#/agora');
    const resumo = page.getByText('2 cargas');
    await resumo.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Celulose: 5.764 de 9.664 t (59,6%)')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Celulose: 5.764 de 9.664 t (59,6%)')).toBeHidden();
  });

  for (const largura of [1280, 1440]) {
    test(`não cria rolagem lateral com quantidades em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgoraComMovimentacao());
      await page.setViewportSize({ width: largura, height: 900 });
      for (const hash of ['#/agora']) {
        await abrir(page, hash);
        const medidas = await page.locator('.tabela-rolagem').first().evaluate((e) => ({ rolagem: e.scrollWidth, cliente: e.clientWidth }));
        expect(medidas.rolagem).toBeLessThanOrEqual(medidas.cliente);
      }
    });
  }

  test('não tem violações de acessibilidade com quantidades', async ({ page }) => {
    await preparar(page, criarAgoraComMovimentacao());
    for (const hash of ['#/agora']) {
      await abrir(page, hash);
      const resultado = await new AxeBuilder({ page }).analyze();
      expect(resultado.violations).toEqual([]);
    }
  });
});

test.describe('alinhamento do progresso', () => {
  const TELAS_PROGRESSO = [
    { hash: '#/agora', tabela: 'Navios por situação' },
  ];
  for (const largura of [1280, 390]) {
    for (const tela of TELAS_PROGRESSO) {
      test(`alinha barra e número em todas as linhas de ${tela.hash.slice(2)} em ${String(largura)}px`, async ({ page }) => {
        await preparar(page, criarAgoraComProgressos());
        await page.setViewportSize({ width: largura, height: 900 });
        await abrir(page, tela.hash);
        const tabela = page.getByRole('table', { name: tela.tabela });
        await expect(tabela).toBeVisible();
        const blocos = tabela.locator('.progresso');
        const total = await blocos.count();
        expect(total).toBeGreaterThanOrEqual(5);
        const barrasEsquerda: number[] = [];
        const textosDireita: number[] = [];
        const larguras: number[] = [];
        let semValor = 0;
        for (let i = 0; i < total; i += 1) {
          const bloco = blocos.nth(i);
          const caixaTexto = await bloco.locator('.progresso-texto').boundingBox();
          expect(caixaTexto).not.toBeNull();
          textosDireita.push((caixaTexto?.x ?? 0) + (caixaTexto?.width ?? 0));
          const barra = bloco.locator('progress');
          if ((await barra.count()) === 0) {
            semValor += 1;
            await expect(bloco.locator('.progresso-texto')).toHaveText('—');
            continue;
          }
          const caixaBarra = await barra.boundingBox();
          expect(caixaBarra).not.toBeNull();
          barrasEsquerda.push(caixaBarra?.x ?? 0);
          larguras.push(caixaBarra?.width ?? 0);
          const lacuna = (caixaTexto?.x ?? 0) - ((caixaBarra?.x ?? 0) + (caixaBarra?.width ?? 0));
          expect(lacuna).toBeGreaterThan(0);
          const alturaTexto = await bloco.locator('.progresso-texto').evaluate((e) => e.getClientRects().length);
          expect(alturaTexto).toBe(1);
        }
        expect(semValor).toBeGreaterThanOrEqual(1);
        expect(barrasEsquerda.length).toBeGreaterThanOrEqual(4);
        for (const x of barrasEsquerda) {
          expect(Math.abs(x - (barrasEsquerda[0] ?? 0))).toBeLessThanOrEqual(0.5);
        }
        for (const x of textosDireita) {
          expect(Math.abs(x - (textosDireita[0] ?? 0))).toBeLessThanOrEqual(0.5);
        }
        for (const l of larguras) {
          expect(Math.abs(l - (larguras[0] ?? 0))).toBeLessThanOrEqual(0.5);
        }
      });
    }
  }

  test('mostra 59,6% inteiro em Agora', async ({ page }) => {
    await preparar(page, criarAgoraComProgressos());
    await abrir(page, '#/agora');
    const texto = page.getByRole('table', { name: 'Navios por situação' }).locator('.progresso-texto', { hasText: '59,6%' });
    await expect(texto).toBeVisible();
    const medidas = await texto.evaluate((e) => ({ rolagem: e.scrollWidth, cliente: e.clientWidth }));
    expect(medidas.rolagem).toBeLessThanOrEqual(medidas.cliente);
  });
});

test.describe('Fila', () => {
  test('abre com Período em 30 dias, título, contagem e horizonte', async ({ page }) => {
    await preparar(page, criarAgoraComHorizontes());
    await abrir(page, '#/fila');
    await expect(page.getByRole('button', { name: /^Período/ })).toContainText('Próximos 30 dias');
    await expect(page.getByRole('heading', { level: 3, name: 'Chegadas previstas nos próximos 30 dias' })).toBeVisible();
    await expect(page.getByText('4 navios previstos')).toBeVisible();
    await expect(page.getByText('Previsões disponíveis até 09/03 (90 dias).')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Navios esperados nos próximos 30 dias' })).toBeVisible();
  });

  test('o Período tem as cinco opções e troca textos e contagem, incluindo Tudo', async ({ page }) => {
    await preparar(page, criarAgoraComHorizontes());
    await abrir(page, '#/fila');
    await page.getByRole('button', { name: /^Período/ }).click();
    await expect(page.getByRole('option')).toHaveText([
      'Próximos 7 dias',
      'Próximos 15 dias',
      'Próximos 30 dias',
      'Próximos 60 dias',
      'Tudo o que houver',
    ]);
    await page.getByRole('option', { name: 'Próximos 15 dias', exact: true }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'Chegadas previstas nos próximos 15 dias' })).toBeVisible();
    await expect(page.getByText('3 navios previstos')).toBeVisible();
    await escolher(page, 'Período', 'Tudo o que houver');
    await expect(page.getByRole('heading', { level: 3, name: 'Todas as chegadas previstas' })).toBeVisible();
    await expect(page.getByText('6 navios previstos')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Todos os navios esperados' })).toBeVisible();
  });

  test('a escolha do período continua depois de recarregar e valor inválido volta ao padrão', async ({ page }) => {
    await preparar(page, criarAgoraComHorizontes());
    await abrir(page, '#/fila');
    await escolher(page, 'Período', 'Próximos 7 dias');
    await page.reload();
    await expect(page.getByRole('button', { name: /^Período/ })).toContainText('Próximos 7 dias');
    await expect(page.getByText('2 navios previstos')).toBeVisible();
    await page.evaluate(() => {
      window.localStorage.setItem('painel.fila.periodo', 'qualquer coisa');
    });
    await page.reload();
    await expect(page.getByRole('button', { name: /^Período/ })).toContainText('Próximos 30 dias');
  });

  test('avisa sem estilo de erro quando o período passa do horizonte', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/fila');
    await escolher(page, 'Período', 'Próximos 60 dias');
    const linha = page.getByText(/As previsões vão só até 20\/12/);
    await expect(linha).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    const cor = await linha.evaluate((elemento) => getComputedStyle(elemento).color);
    expect(cor).not.toMatch(/^rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)$/);
  });

  test('o filtro Terminal vale para Na barra e para as chegadas', async ({ page }) => {
    await preparar(page, criarAgoraComHorizontes());
    await abrir(page, '#/fila');
    await expect(page.getByRole('button', { name: /^Terminal/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Empresa/ })).toBeVisible();
    await page.getByRole('button', { name: /^Terminal/ }).click();
    await expect(page.getByRole('option')).toHaveText(['Todos os terminais', 'Capuaba', 'TVV', 'Vitória']);
    await page.getByRole('option', { name: 'Capuaba', exact: true }).click();
    await expect(page.getByText('1 navio na barra')).toBeVisible();
    await expect(page.getByText('3 navios previstos')).toBeVisible();
    const barra = page.getByRole('table', { name: 'Navios na barra com horas de espera' });
    await expect(barra.getByText('GRAN VIA')).toBeVisible();
    await expect(barra.getByText('ATLANTIC STAR')).toHaveCount(0);
  });

  test('o Terminal escolhido na Fila vale também no Agora e volta ao limpar', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/fila');
    await escolher(page, 'Terminal', 'TVV');
    await page.getByRole('link', { name: 'Agora' }).click();
    await expect(page.getByText('2 navios na lista')).toBeVisible();
    await escolher(page, 'Terminal', 'Todos os terminais');
    await expect(page.getByText('7 navios na lista')).toBeVisible();
  });

  for (const largura of [390, 1280]) {
    test(`filtros e linha de horizonte cabem sem rolagem horizontal em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgoraComHorizontes());
      await page.setViewportSize({ width: largura, height: 900 });
      await abrir(page, '#/fila');
      await escolher(page, 'Período', 'Próximos 60 dias');
      const medidas = await page.evaluate(() => {
        const horizonte = document.querySelector('.horizonte')?.getBoundingClientRect();
        return {
          sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          direita: horizonte?.right ?? 0,
          janela: window.innerWidth,
        };
      });
      expect(medidas.sobra).toBeLessThanOrEqual(0);
      expect(medidas.direita).toBeLessThanOrEqual(medidas.janela);
    });
  }

  test('sem violações sérias de acessibilidade com a lista de Período aberta', async ({ page }) => {
    await preparar(page, criarAgoraComHorizontes());
    await abrir(page, '#/fila');
    await page.getByRole('button', { name: /^Período/ }).click();
    await expect(page.getByRole('combobox', { name: 'Pesquisar em Período' })).toBeFocused();
    const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    const graves = resultado.violations;
    expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test.describe('tabelas sem rolagem lateral no desktop', () => {
  for (const largura of [1280, 1440]) {
    for (const tela of TELAS) {
      test(`${tela.titulo} cabe sem rolagem horizontal em ${String(largura)}px`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: 900 });
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        const regioes = page.locator('.tabela-rolagem');
        expect(await regioes.count()).toBeGreaterThan(0);
        const estouros = await regioes.evaluateAll((elementos) =>
          elementos.map((elemento) => elemento.scrollWidth - elemento.clientWidth),
        );
        for (const estouro of estouros) {
          expect(estouro).toBeLessThanOrEqual(0);
        }
      });
    }
  }

  async function conferirEtiquetasDeSentido(page: Page, nome: string) {
    const tabela = page.getByRole('table', { name: nome });
    const etiquetas = tabela.locator('.situacao-sentidos .etiqueta');
    expect(await etiquetas.count()).toBeGreaterThan(0);
    const dados = await etiquetas.evaluateAll((elementos) =>
      elementos.map((elemento) => ({
        texto: elemento.textContent,
        classe: elemento.classList.value,
        borda: getComputedStyle(elemento).borderTopWidth,
      })),
    );
    for (const item of dados) {
      expect(['Embarque', 'Desembarque']).toContain(item.texto);
      expect(item.classe).toContain(item.texto === 'Embarque' ? 'etiqueta-verde-agua' : 'etiqueta-pessego');
      expect(item.borda).toBe('1px');
    }
    const posicoes = await tabela.locator('.situacao').evaluateAll((blocos) =>
      blocos
        .filter((bloco) => bloco.querySelector('.situacao-sentidos') !== null)
        .map((bloco) => {
          const situacao = (bloco.children[0] as HTMLElement).getBoundingClientRect();
          const sentidos = (bloco.children[1] as HTMLElement).getBoundingClientRect();
          return { dx: Math.abs(sentidos.left - situacao.left), dy: sentidos.top - situacao.bottom };
        }),
    );
    expect(posicoes.length).toBeGreaterThan(0);
    for (const posicao of posicoes) {
      expect(posicao.dx).toBeLessThanOrEqual(1);
      expect(posicao.dy).toBeGreaterThanOrEqual(3);
      expect(posicao.dy).toBeLessThanOrEqual(5);
    }
    await expect(tabela.locator('td', { hasText: /Embarque:|Desembarque:/ })).toHaveCount(0);
  }

  test('a Situacao mostra o sentido como etiqueta embaixo da situacao no Agora', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/agora');
    await conferirEtiquetasDeSentido(page, 'Navios por situação');
  });

  test('a Fila mostra o sentido como etiqueta nas duas tabelas', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/fila');
    for (const nome of ['Navios na barra com horas de espera', 'Navios esperados nos próximos 30 dias']) {
      await conferirEtiquetasDeSentido(page, nome);
    }
  });

  test('a Fila tem a coluna Situação antes de Terminal nas duas tabelas', async ({ page }) => {
    await preparar(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await abrir(page, '#/fila');
    for (const nome of ['Navios na barra com horas de espera', 'Navios esperados nos próximos 30 dias']) {
      const cabecalhos = await page.getByRole('table', { name: nome }).locator('th').allTextContents();
      const situacao = cabecalhos.findIndex((texto) => texto.startsWith('Situação'));
      expect(situacao).toBeGreaterThan(-1);
      expect(cabecalhos[situacao + 1]).toBe('Terminal');
    }
  });
});

test.describe('capturas', () => {
  const pasta = process.env['CAPTURAS_DIR'];
  test.skip(pasta === undefined, 'defina CAPTURAS_DIR para gerar as capturas');
  for (const [nome, largura, altura] of [['desktop', 1280, 900], ['celular', 390, 844]] as const) {
    test(`captura ${nome} do login`, async ({ page }) => {
      await preparar(page, criarAgora(), { logado: false });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
      await page.screenshot({ path: join(pasta ?? '.', `captura-login-${nome}.png`), fullPage: true });
    });
    test(`captura ${nome} do login com erro`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        logado: false,
        respostas: { 'POST /api/login': (rota) => erro(rota, 401, 'credenciais_invalidas', 'Usuário ou senha inválidos.') },
      });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await entrar(page);
      await expect(page.getByRole('alert')).toContainText('Usuário ou senha inválidos.');
      await page.screenshot({ path: join(pasta ?? '.', `captura-login-erro-${nome}.png`), fullPage: true });
    });
    for (const tela of TELAS) {
      test(`captura ${nome} de ${tela.titulo}`, async ({ page }) => {
        await preparar(page);
        await page.setViewportSize({ width: largura, height: altura });
        await abrir(page, tela.hash);
        await expect(page.getByRole('heading', { level: 2, name: tela.titulo })).toBeVisible();
        await page.screenshot({ path: join(pasta ?? '.', `captura-${nome}-${tela.hash.slice(2)}.png`), fullPage: true });
      });
    }
    test(`captura ${nome} de Acessos`, async ({ page }) => {
      await preparar(page, criarAgora(), { admin: true });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/acessos');
      await expect(page.getByRole('table', { name: 'Acessos ao painel' })).toBeVisible();
      await page.screenshot({ path: join(pasta ?? '.', `captura-${nome}-acessos.png`), fullPage: true });
    });
    test(`captura ${nome} de Acessos sem permissão`, async ({ page }) => {
      await preparar(page, criarAgora(), {
        admin: true,
        respostas: { 'GET /api/acessos': (rota) => erro(rota, 403, 'proibido', 'Acesso restrito.') },
      });
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/acessos');
      await expect(page.getByRole('alert')).toContainText('Acesso restrito.');
      await page.screenshot({ path: join(pasta ?? '.', `captura-${nome}-acessos-restrito.png`), fullPage: true });
    });
    test(`captura ${nome} do progresso em agora`, async ({ page }) => {
      await preparar(page, criarAgoraComProgressos());
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await page.screenshot({ path: join(pasta ?? '.', `captura-progresso-${nome}-agora.png`), fullPage: true });
    });
    test(`captura ${nome} das quantidades em agora`, async ({ page }) => {
      await preparar(page, criarAgoraComMovimentacao());
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await page.getByText('2 cargas').first().click();
      await page.screenshot({ path: join(pasta ?? '.', `captura-quantidades-${nome}-agora.png`), fullPage: true });
    });
    for (const periodo of [{ rotulo: 'Próximos 30 dias', nome: '30' }, { rotulo: 'Tudo o que houver', nome: 'tudo' }]) {
      test(`captura ${nome} da Fila com período ${periodo.nome}`, async ({ page }) => {
        await preparar(page, criarAgoraComHorizontes());
        await page.setViewportSize({ width: largura, height: altura });
        await abrir(page, '#/fila');
        if (periodo.nome !== '30') {
          await escolher(page, 'Período', periodo.rotulo);
        }
        await expect(page.getByRole('button', { name: /^Período/ })).toContainText(periodo.rotulo);
        await page.screenshot({ path: join(pasta ?? '.', `captura-fila-${periodo.nome}-${nome}.png`), fullPage: true });
      });
    }
    test(`captura ${nome} com a lista aberta`, async ({ page }) => {
      await preparar(page);
      await page.setViewportSize({ width: largura, height: altura });
      await abrir(page, '#/agora');
      await page.getByRole('button', { name: /^Empresa/ }).click();
      await page.screenshot({ path: join(pasta ?? '.', `captura-${nome}-lista-aberta.png`) });
    });
  }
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
  test('o build traz a CSP exata e o referrer', () => {
    const html = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8').replaceAll('&#39;', "'");
    expect(html).toContain(CSP_ESPERADA);
    expect(html).not.toContain('unsafe-inline');
    expect(html).not.toContain('unsafe-eval');
    expect(html).not.toContain('raw.githubusercontent.com');
    expect(html).toContain('name="referrer" content="no-referrer"');
  });

  test('o build não publica mapas de código', () => {
    const arquivos = readdirSync(join(process.cwd(), 'dist', 'assets'));
    expect(arquivos.filter((nome) => nome.endsWith('.map'))).toEqual([]);
  });

  test('só pede recursos da própria origem, sem violar a CSP', async ({ page, baseURL }) => {
    const gravacao = await preparar(page);
    for (const tela of TELAS) {
      await abrir(page, tela.hash);
    }
    const origemPropria = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
    const externas = gravacao.urls
      .filter((url) => !url.startsWith('data:') && !url.startsWith('blob:'))
      .filter((url) => new URL(url).origin !== origemPropria);
    expect(externas).toEqual([]);
    expect(gravacao.violacoesCsp).toEqual([]);
    expect(gravacao.errosPagina).toEqual([]);
  });

  test('só chama os caminhos fixos da API e sem repetição em laço', async ({ page }) => {
    const gravacao = await preparar(page);
    await abrir(page, '#/agora');
    await abrir(page, '#/fila');
    expect(new Set(gravacao.chamadas)).toEqual(new Set(['GET /api/sessao', 'GET /api/agora']));
    expect(gravacao.chamadas.filter((c) => c === 'GET /api/agora').length).toBeLessThanOrEqual(3);
  });

  test('texto com HTML nos dados aparece como texto e não executa', async ({ page }) => {
    const gravacao = await preparar(page, criarAgoraMalicioso());
    let dialogo = false;
    page.on('dialog', async (d) => {
      dialogo = true;
      await d.dismiss();
    });
    await abrir(page, '#/agora');
    await expect(page.getByRole('table', { name: 'Navios por situação' }).getByText(CARGA_HTML).first()).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
    await page.getByRole('button', { name: /^Empresa/ }).click();
    const pesquisa = page.getByRole('combobox', { name: 'Pesquisar em Empresa' });
    await pesquisa.fill('<img src=x onerror=alert(1)>');
    await expect(page.getByRole('status').filter({ hasText: 'Nenhum resultado' })).toBeVisible();
    await pesquisa.fill('((');
    await expect(page.getByRole('status').filter({ hasText: 'Nenhum resultado para “((”.' })).toBeVisible();
    expect(await page.locator('main img').count()).toBe(0);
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
    await preparar(page, criarAgora(), { respostas: { 'GET /api/agora': (rota) => rota.fulfill({ status: 500, body: 'erro' }) } });
    await abrir(page, '#/agora');
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar os dados do painel.');
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('mostra a mensagem do 503 sem dados', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: { 'GET /api/agora': (rota) => erro(rota, 503, 'sem_dados', 'Ainda não há dados coletados.') },
    });
    await abrir(page, '#/agora');
    await expect(page.getByText('Ainda não há dados coletados.')).toBeVisible();
  });

  test('mostra o horário de Brasília no rodapé', async ({ page }) => {
    await preparar(page);
    await abrir(page, '#/agora');
    await expect(page.getByRole('contentinfo')).toContainText('09/12/2026 13:30');
  });
});

test.describe('Atualizar agora', () => {
  const ANTIGO = '2026-12-09T13:30:00-03:00';
  const NOVO = '2026-12-09T13:58:00-03:00';
  const retorno = (page: Page) => page.getByRole('region', { name: 'Atualização dos dados' }).getByRole('status').nth(1);

  function respostaAgora(atrasoMs = 0) {
    return {
      'GET /api/agora': async (rota: Route, numero: number) => {
        if (numero > 1 && atrasoMs > 0) {
          await new Promise((resolver) => setTimeout(resolver, atrasoMs));
        }
        await json(rota, 200, criarAgoraComVerificacao(numero > 1 ? NOVO : ANTIGO));
      },
    };
  }

  test('mostra o carregando, ignora cliques repetidos e anuncia os dados novos', async ({ page }) => {
    const gravacao = await preparar(page, criarAgora(), { respostas: respostaAgora(700) });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar agora' }).click();
    const ocupado = page.getByRole('button', { name: /Atualizando/ });
    await expect(ocupado).toBeDisabled();
    await expect(ocupado).toHaveAttribute('aria-busy', 'true');
    await ocupado.dispatchEvent('click');
    await ocupado.dispatchEvent('click');
    await expect(retorno(page)).toHaveText('Dados atualizados em 13:58');
    await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeEnabled();
    expect(gravacao.chamadas.filter((c) => c === 'GET /api/agora')).toHaveLength(2);
  });

  test('devolve o foco ao botão depois de atualizar pelo teclado', async ({ page }) => {
    await preparar(page, criarAgora(), { respostas: respostaAgora(300) });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar agora' }).focus();
    await page.keyboard.press('Enter');
    await expect(retorno(page)).toContainText('Dados atualizados em 13:58');
    await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeFocused();
  });

  test('em erro mostra a mensagem e mantém os dados na tela', async ({ page }) => {
    await preparar(page, criarAgora(), {
      respostas: {
        'GET /api/agora': async (rota, numero) => {
          if (numero > 1) {
            await rota.fulfill({ status: 500, body: 'erro' });
            return;
          }
          await json(rota, 200, criarAgoraComVerificacao(ANTIGO));
        },
      },
    });
    await abrir(page, '#/agora');
    await page.getByRole('button', { name: 'Atualizar agora' }).click();
    await expect(retorno(page)).toHaveText('Falha ao atualizar');
    await expect(page.getByText('7 navios na lista')).toBeVisible();
  });

  for (const largura of LARGURAS_AXE) {
    test(`sem violações sérias e sem rolagem horizontal com a mensagem de retorno em ${String(largura)}px`, async ({ page }) => {
      await preparar(page, criarAgora(), { respostas: respostaAgora() });
      await page.setViewportSize({ width: largura, height: 844 });
      await abrir(page, '#/agora');
      await page.getByRole('button', { name: 'Atualizar agora' }).click();
      await expect(retorno(page)).toContainText('Dados atualizados em 13:58');
      expect(await semViolacoes(page)).toEqual([]);
      const estouro = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(estouro).toBeLessThanOrEqual(0);
    });
  }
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
    await page.getByRole('button', { name: 'Atualizar agora' }).click();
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
