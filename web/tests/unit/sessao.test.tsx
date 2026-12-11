import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  caminhoDaEntrada,
  urlDaEntrada,
  criarAcessos,
  criarAgora,
  criarSessao,
  erroApi,
  fetchPorRotas,
  resposta,
  rotasApi,
  SENHA_FICTICIA,
  semCorpo,
  USUARIO_FICTICIO,
  type Manipulador,
} from '../fixtures/dados';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
  window.location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function instalar(rotas: Record<string, Manipulador>) {
  const simulado = vi.fn(fetchPorRotas(rotas));
  vi.stubGlobal('fetch', simulado);
  return simulado;
}

function chamadasA(simulado: ReturnType<typeof instalar>, metodo: string, caminho: string): number {
  return simulado.mock.calls.filter(([entrada, init]) => {
    const requisicao = init;
    return caminhoDaEntrada(entrada) === caminho && (requisicao?.method ?? 'GET') === metodo;
  }).length;
}

async function entrar(usuario: ReturnType<typeof userEvent.setup>): Promise<void> {
  await usuario.type(screen.getByLabelText('Usuário'), USUARIO_FICTICIO);
  await usuario.type(screen.getByLabelText('Senha'), SENHA_FICTICIA);
  await usuario.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('verificação da sessão ao abrir', () => {
  it('mostra o login sem mensagem e sem buscar dados quando não há sessão', async () => {
    const simulado = instalar(rotasApi({ logado: false }));
    render(<App />);
    expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(chamadasA(simulado, 'GET', '/api/agora')).toBe(0);
    expect(chamadasA(simulado, 'GET', '/api/sessao')).toBe(1);
  });

  it('mostra o painel direto quando a sessão é válida', async () => {
    instalar(rotasApi());
    render(<App />);
    expect(await screen.findByText('5 navios · 6 operações')).toBeInTheDocument();
    expect(screen.getByText(USUARIO_FICTICIO)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('avisa quando não consegue falar com a API', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('rede')));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível conectar. Tente de novo.');
  });

  it('não aceita sessão com admin fora do formato', async () => {
    instalar({ ...rotasApi(), 'GET /api/sessao': () => resposta({ ...criarSessao(), admin: 'true' }) });
    render(<App />);
    expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Acessos' })).toBeNull();
  });
});

describe('entrar', () => {
  it('faz login, confirma a sessão, mostra o painel e leva o foco ao conteúdo', async () => {
    let logado = false;
    const simulado = instalar({
      ...rotasApi(),
      'GET /api/sessao': () => (logado ? resposta(criarSessao()) : erroApi(401, 'nao_autenticado', 'Sessão inválida.')),
      'POST /api/login': () => {
        logado = true;
        return semCorpo();
      },
    });
    render(<App />);
    await screen.findByRole('form', { name: 'Entrar' });
    await entrar(userEvent.setup());
    expect(await screen.findByText('5 navios · 6 operações')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    const login = simulado.mock.calls.find(([entrada]) => caminhoDaEntrada(entrada) === '/api/login');
    expect(login?.[0]).toBe('/api/login');
    expect(JSON.parse((login?.[1] as RequestInit).body as string)).toEqual({ usuario: USUARIO_FICTICIO, senha: SENHA_FICTICIA });
    expect(document.body.innerHTML).not.toContain(SENHA_FICTICIA);
    expect(window.location.href).not.toContain('senha');
  });

  it.each([
    [401, 'nao_autenticado', 'Usuário ou senha inválidos.'],
    [429, 'muitas_tentativas', 'Muitas tentativas. Tente de novo em 15 minutos.'],
    [400, 'invalido', 'Informe usuário e senha.'],
  ])('mostra a mensagem do status %i e continua no login', async (status, codigo, mensagem) => {
    const simulado = instalar({
      ...rotasApi({ logado: false }),
      'POST /api/login': () => erroApi(status, codigo, mensagem),
    });
    render(<App />);
    await screen.findByRole('form', { name: 'Entrar' });
    await entrar(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem);
    expect(screen.getByLabelText('Senha')).toHaveValue('');
    expect(chamadasA(simulado, 'GET', '/api/agora')).toBe(0);
  });

  it('usa texto fixo quando a mensagem da API é grande demais e nunca interpreta HTML', async () => {
    instalar({
      ...rotasApi({ logado: false }),
      'POST /api/login': () => resposta({ erro: 'x', mensagem: `<b>${'a'.repeat(300)}</b>` }, 401),
    });
    render(<App />);
    await screen.findByRole('form', { name: 'Entrar' });
    await entrar(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuário ou senha inválidos.');
    expect(document.querySelector('b')).toBeNull();
  });

  it('mostra erro de conexão quando o login falha na rede', async () => {
    instalar({
      ...rotasApi({ logado: false }),
      'POST /api/login': () => Promise.reject(new TypeError('rede')),
    });
    render(<App />);
    await screen.findByRole('form', { name: 'Entrar' });
    await entrar(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível conectar. Tente de novo.');
  });

  it('com login 204 e sessão 401 avisa que não manteve a sessão, sem repetir pedidos', async () => {
    const simulado = instalar({
      ...rotasApi({ logado: false }),
      'POST /api/login': () => semCorpo(),
    });
    render(<App />);
    await screen.findByRole('form', { name: 'Entrar' });
    await entrar(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível manter a sessão. Tente de novo.');
    expect(chamadasA(simulado, 'POST', '/api/login')).toBe(1);
    expect(chamadasA(simulado, 'GET', '/api/sessao')).toBe(2);
    expect(chamadasA(simulado, 'GET', '/api/agora')).toBe(0);
  });
});

describe('sessão expirada e sair', () => {
  it('um 401 nos dados volta ao login com aviso, uma única vez', async () => {
    let expirou = false;
    const simulado = instalar({
      ...rotasApi(),
      'GET /api/agora': () => (expirou ? erroApi(401, 'nao_autenticado', 'Sessão inválida.') : resposta(criarAgora())),
    });
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    expirou = true;
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sua sessão expirou. Entre de novo.');
    expect(screen.getByRole('form', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByText('5 navios · 6 operações')).toBeNull();
    expect(chamadasA(simulado, 'GET', '/api/agora')).toBe(2);
  });

  it('Sair volta ao login sem aviso, chama o logout e não deixa dados na tela', async () => {
    const simulado = instalar(rotasApi());
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('form', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('MACAE')).toBeNull();
    expect(screen.queryByText(USUARIO_FICTICIO, { selector: '.usuario' })).toBeNull();
    await waitFor(() => {
      expect(chamadasA(simulado, 'POST', '/api/logout')).toBe(1);
    });
  });

  it('descarta a resposta de dados que chega depois de Sair', async () => {
    let liberar: (corpo: Response) => void = () => undefined;
    let primeira = true;
    instalar({
      ...rotasApi(),
      'GET /api/agora': () => {
        if (primeira) {
          primeira = false;
          return resposta(criarAgora());
        }
        return new Promise<Response>((resolver) => {
          liberar = resolver;
        });
      },
    });
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'Atualizar' }));
    await usuario.click(screen.getByRole('button', { name: 'Sair' }));
    await screen.findByRole('form', { name: 'Entrar' });
    await act(async () => {
      liberar(resposta(criarAgora()));
      await Promise.resolve();
    });
    expect(screen.queryByText('MACAE')).toBeNull();
    expect(screen.getByRole('form', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('descarta a resposta de acessos que chega depois de Sair', async () => {
    window.location.hash = '#/acessos';
    let liberar: (corpo: Response) => void = () => undefined;
    instalar({
      ...rotasApi({ admin: true }),
      'GET /api/acessos': () =>
        new Promise<Response>((resolver) => {
          liberar = resolver;
        }),
    });
    render(<App />);
    await screen.findByRole('button', { name: 'Sair' });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'Sair' }));
    await screen.findByRole('form', { name: 'Entrar' });
    await act(async () => {
      liberar(resposta({ acessos: criarAcessos() }));
      await Promise.resolve();
    });
    expect(screen.getByRole('form', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByText('192.0.2.10')).toBeNull();
    expect(screen.queryByRole('table', { name: 'Acessos ao painel' })).toBeNull();
  });
});

describe('aba Acessos e perfil', () => {
  it('administrador vê a aba Acessos e a tabela com os registros', async () => {
    const simulado = instalar(rotasApi({ admin: true }));
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    const abas = within(screen.getByRole('navigation', { name: 'Telas' })).getAllByRole('link');
    expect(abas.map((aba) => aba.textContent)).toEqual(['Agora', 'Fila', 'Acessos', 'Coleta']);
    act(() => {
      window.location.hash = '#/acessos';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    const tabela = await screen.findByRole('table', { name: 'Acessos ao painel' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(5);
    expect(within(tabela).getAllByText('192.0.2.10', { selector: 'td' })).toHaveLength(2);
    expect(screen.getByText('4 registros')).toBeInTheDocument();
    expect(simulado.mock.calls.some(([entrada]) => urlDaEntrada(entrada) === '/api/acessos?dias=7')).toBe(true);
  });

  it('não administrador não vê a aba e não chama a API de acessos nem por endereço direto', async () => {
    window.location.hash = '#/acessos';
    const simulado = instalar(rotasApi({ admin: false }));
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    expect(screen.queryByRole('link', { name: 'Acessos' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Agora' })).toBeInTheDocument();
    expect(chamadasA(simulado, 'GET', '/api/acessos')).toBe(0);
  });

  it('troca o período usando só valores da lista fixa', async () => {
    window.location.hash = '#/acessos';
    const simulado = instalar(rotasApi({ admin: true }));
    render(<App />);
    await screen.findByRole('table', { name: 'Acessos ao painel' });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: /^Período/ }));
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      'Últimos 7 dias',
      'Últimos 30 dias',
      'Últimos 90 dias',
    ]);
    await usuario.click(screen.getByRole('option', { name: 'Últimos 90 dias' }));
    await waitFor(() => {
      expect(simulado.mock.calls.some(([entrada]) => urlDaEntrada(entrada) === '/api/acessos?dias=90')).toBe(true);
    });
  });

  it('mostra cada campo da API como texto literal', async () => {
    window.location.hash = '#/acessos';
    const html = '<img src=x onerror=alert(1)>';
    instalar({
      ...rotasApi({ admin: true }),
      'GET /api/acessos': () =>
        resposta({
          acessos: [{ em: '2026-12-09T13:00:00-03:00', usuario: html, ip: '<b>1</b>', navegador: '<script>alert(2)</script>', resultado: 'entrou' }],
        }),
    });
    const { container } = render(<App />);
    await screen.findByRole('table', { name: 'Acessos ao painel' });
    expect(screen.getByText(html)).toBeInTheDocument();
    expect(screen.getByText('<b>1</b>')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('com 403 depois de uma resposta 200 apaga os registros e mostra acesso restrito', async () => {
    window.location.hash = '#/acessos';
    let negar = false;
    instalar({
      ...rotasApi({ admin: true }),
      'GET /api/acessos': () =>
        negar ? erroApi(403, 'proibido', 'Acesso restrito.') : resposta({ acessos: criarAcessos() }),
    });
    render(<App />);
    await screen.findByRole('table', { name: 'Acessos ao painel' });
    negar = true;
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: /^Período/ }));
    await usuario.click(screen.getByRole('option', { name: 'Últimos 30 dias' }));
    expect(await screen.findByText('Acesso restrito.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Acessos ao painel' })).toBeNull();
    expect(screen.queryByText('192.0.2.10')).toBeNull();
  });

  it('troca de administrador para comum na mesma aba sem sobrar aba nem registros', async () => {
    window.location.hash = '#/acessos';
    let admin = true;
    instalar({
      ...rotasApi(),
      'GET /api/sessao': () => resposta(criarSessao(admin)),
      'GET /api/acessos': () => resposta({ acessos: criarAcessos() }),
    });
    render(<App />);
    await screen.findByRole('table', { name: 'Acessos ao painel' });
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'Sair' }));
    await screen.findByRole('form', { name: 'Entrar' });
    admin = false;
    await entrar(usuario);
    await screen.findByText('5 navios · 6 operações');
    expect(screen.queryByRole('link', { name: 'Acessos' })).toBeNull();
    expect(screen.queryByRole('table', { name: 'Acessos ao painel' })).toBeNull();
    expect(screen.queryByText('192.0.2.10')).toBeNull();
  });

  it('mostra erro com repetição quando a API de acessos falha', async () => {
    window.location.hash = '#/acessos';
    instalar({ ...rotasApi({ admin: true }), 'GET /api/acessos': () => erroApi(500, 'erro_interno', 'Erro.') });
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os acessos.');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('estado sem dados', () => {
  it('mostra a mensagem da API quando ela responde 503 sem dados', async () => {
    instalar({ ...rotasApi(), 'GET /api/agora': () => erroApi(503, 'sem_dados', 'Ainda não há dados coletados.') });
    render(<App />);
    expect(await screen.findByText('Ainda não há dados coletados.')).toBeInTheDocument();
  });
});
