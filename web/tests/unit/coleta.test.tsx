import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  CARGA_HTML,
  caminhoDaEntrada,
  criarExecucao,
  criarSaude,
  erroApi,
  fetchPorRotas,
  resposta,
  rotasApi,
  TEXTO_BIDI,
  TEXTO_LONGO,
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

function chamadasA(simulado: ReturnType<typeof instalar>, caminho: string): number {
  return simulado.mock.calls.filter(([entrada]) => caminhoDaEntrada(entrada) === caminho).length;
}

async function abrirColeta(rotas: Record<string, Manipulador> = rotasApi({ admin: true })) {
  window.location.hash = '#/coleta';
  const simulado = instalar(rotas);
  render(<App />);
  await screen.findByRole('heading', { level: 2, name: 'Coleta' });
  return simulado;
}

describe('aba Coleta', () => {
  it('aparece ao lado de Acessos só para admin', async () => {
    instalar(rotasApi({ admin: true }));
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    const abas = within(screen.getByRole('navigation', { name: 'Telas' })).getAllByRole('link');
    expect(abas.map((aba) => aba.textContent)).toEqual(['Agora', 'Fila', 'Acessos', 'Coleta']);
  });

  it('não aparece sem admin e o hash direto não abre nem chama a API', async () => {
    window.location.hash = '#/coleta';
    const simulado = instalar(rotasApi({ admin: false }));
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    expect(screen.queryByRole('link', { name: 'Coleta' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Agora' })).toBeInTheDocument();
    expect(chamadasA(simulado, '/api/saude')).toBe(0);
  });

  it('busca /api/saude ao abrir com cookie do mesmo site e sem cache', async () => {
    const simulado = await abrirColeta();
    await screen.findByRole('table', { name: 'Execuções da coleta' });
    const chamada = simulado.mock.calls.find(([entrada]) => caminhoDaEntrada(entrada) === '/api/saude');
    expect(chamada?.[1]).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store' });
  });

  it('mostra os cartões de situação', async () => {
    await abrirColeta();
    const cartoes = await screen.findByRole('list', { name: 'Situação da coleta' });
    const valor = (rotulo: string): string | null | undefined => within(cartoes).getByText(rotulo).previousSibling?.textContent;
    expect(valor('Última execução')).toBe('10/12/2026 20:44');
    expect(valor('Última leitura boa')).toBe('10/12/2026 20:40');
    expect(valor('Falhas seguidas')).toBe('1');
    expect(valor('Login bloqueado até')).toBe('—');
    expect(valor('Sessão do SCE')).toBe('Sim');
  });

  it('mostra login bloqueado e sessão do SCE como Não', async () => {
    const saude = { ...criarSaude(), login_bloqueado_ate: '2026-12-10T21:15:00-03:00', sessao_sce: false };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    const cartoes = await screen.findByRole('list', { name: 'Situação da coleta' });
    expect(within(cartoes).getByText('Login bloqueado até').previousSibling).toHaveTextContent('10/12/2026 21:15');
    expect(within(cartoes).getByText('Sessão do SCE').previousSibling).toHaveTextContent('Não');
  });

  it('mostra a contagem das últimas 24 h e os motivos em texto simples', async () => {
    await abrirColeta();
    const contagem = await screen.findByRole('list', { name: 'Execuções por resultado nas últimas 24 horas' });
    expect(within(contagem).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Ok 1380',
      'Sem mudança 0',
      'Falhou 12',
      'Layout mudou 0',
      'Sem credencial 0',
      'Ignorada 2',
    ]);
    const motivos = screen.getByRole('list', { name: 'Motivos de falha nas últimas 24 horas' });
    expect(within(motivos).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'o acesso ao SCE expirou e o novo login não entrou: 4',
      'o SCE demorou a responder: 8',
    ]);
  });

  it('mostra a tabela com cabeçalhos, etiquetas de texto e valores de cada execução', async () => {
    await abrirColeta();
    const tabela = await screen.findByRole('table', { name: 'Execuções da coleta' });
    const cabecalhos = within(tabela).getAllByRole('columnheader').map((c) => c.textContent);
    expect(cabecalhos).toEqual(['Hora', 'Resultado', 'Motivo', 'Etapa', 'Tempo (s)', 'Requisições', 'Cartões', 'Viagens lidas', 'Mudanças']);
    const linhas = within(tabela).getAllByRole('row');
    expect(linhas).toHaveLength(7);
    const primeira = within(linhas[1] as HTMLElement).getAllByRole('cell').map((c) => c.textContent);
    expect(primeira).toEqual(['10/12/2026 20:44', 'Falhou', 'o SCE demorou a responder', 'Ternos', '4,2', '7', '14', '2', '3']);
    const ok = within(linhas[2] as HTMLElement).getAllByRole('cell').map((c) => c.textContent);
    expect(ok.slice(1, 4)).toEqual(['Ok', '—', '—']);
    expect(screen.getByText('6 execuções')).toBeInTheDocument();
  });

  it('mostra cartões null como traço e não oculta nada', async () => {
    const saude = { ...criarSaude(), execucoes: [criarExecucao({ cartoes: null, motivo: null, etapa: null, status_http: null })] };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    const tabela = await screen.findByRole('table', { name: 'Execuções da coleta' });
    const celulas = within(within(tabela).getAllByRole('row')[1] as HTMLElement).getAllByRole('cell').map((c) => c.textContent);
    expect(celulas.slice(2, 6)).toEqual(['—', '—', '4,2', '7']);
    expect(celulas[6]).toBe('—');
    expect(screen.queryByText(/formato inesperado/)).toBeNull();
  });

  it('descarta só a execução ruim, mantém as demais e avisa quantas foram ocultadas', async () => {
    const saude = {
      ...criarSaude(),
      execucoes: [criarExecucao({ id: 'a' }), criarExecucao({ id: 'b', ms: -1 }), criarExecucao({ id: 'c', cartoes: 'x' }), criarExecucao({ id: 'd' })],
    };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    const tabela = await screen.findByRole('table', { name: 'Execuções da coleta' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('2 execuções com formato inesperado foram ocultadas.')).toBeInTheDocument();
    expect(screen.getByText('2 execuções')).toBeInTheDocument();
  });

  it('aceita campos null da saúde e mostra traço nos cartões', async () => {
    const saude = { ...criarSaude(), ultima_execucao: null, ultima_leitura_boa: null, login_bloqueado_ate: null };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    const cartoes = await screen.findByRole('list', { name: 'Situação da coleta' });
    expect(within(cartoes).getByText('Última execução').previousSibling).toHaveTextContent('—');
    expect(within(cartoes).getByText('Última leitura boa').previousSibling).toHaveTextContent('—');
  });

  it('o filtro Só falhas deixa só falhou, layout_mudou e sem_credencial', async () => {
    await abrirColeta();
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const tabela = await screen.findByRole('table', { name: 'Execuções da coleta' });
    await usuario.click(screen.getByRole('checkbox', { name: 'Só falhas' }));
    const resultados = within(tabela)
      .getAllByRole('row')
      .slice(1)
      .map((linha) => within(linha).getAllByRole('cell')[1]?.textContent);
    expect(resultados).toEqual(['Falhou', 'Layout mudou', 'Sem credencial']);
    expect(screen.getByText('3 execuções')).toBeInTheDocument();
    await usuario.click(screen.getByRole('checkbox', { name: 'Só falhas' }));
    expect(within(tabela).getAllByRole('row')).toHaveLength(7);
  });

  it('mostra mensagem de vazio sem execuções e sem motivos', async () => {
    const saude = { ...criarSaude(), execucoes: [], motivos_24h: {} };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    expect(await screen.findByText('Nenhuma execução registrada.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum motivo de falha nas últimas 24 horas.')).toBeInTheDocument();
  });

  it('busca de novo a cada 60 segundos e não busca com a aba oculta', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    window.location.hash = '#/coleta';
    const simulado = instalar(rotasApi({ admin: true }));
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chamadasA(simulado, '/api/saude')).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(chamadasA(simulado, '/api/saude')).toBe(2);
    const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(chamadasA(simulado, '/api/saude')).toBe(2);
    visibilidade.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chamadasA(simulado, '/api/saude')).toBe(3);
    visibilidade.mockRestore();
  });

  it('403 mostra Acesso restrito e esconde a aba', async () => {
    await abrirColeta({
      ...rotasApi({ admin: true }),
      'GET /api/saude': () => erroApi(403, 'proibido', 'Acesso restrito.'),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Acesso restrito.');
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Coleta' })).toBeNull();
    });
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('401 volta ao login com aviso de sessão expirada', async () => {
    await abrirColeta({
      ...rotasApi({ admin: true }),
      'GET /api/saude': () => erroApi(401, 'nao_autenticado', 'Sessão inválida.'),
    });
    expect(await screen.findByText('Sua sessão expirou. Entre de novo.')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('erro de rede mostra mensagem com botão de repetir', async () => {
    let falhar = true;
    await abrirColeta({
      ...rotasApi({ admin: true }),
      'GET /api/saude': () => (falhar ? new Response('x', { status: 500 }) : resposta(criarSaude())),
    });
    expect(await screen.findByText('Não foi possível carregar a saúde da coleta.')).toBeInTheDocument();
    falhar = false;
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table', { name: 'Execuções da coleta' })).toBeInTheDocument();
  });

  it('resposta com tipo errado é rejeitada e mostra erro', async () => {
    await abrirColeta({
      ...rotasApi({ admin: true }),
      'GET /api/saude': () => resposta({ ...criarSaude(), falhas_seguidas: -4 }),
    });
    expect(await screen.findByText('Não foi possível carregar a saúde da coleta.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('texto hostil da API aparece como texto, sem elementos nem links', async () => {
    const saude = {
      ...criarSaude(),
      motivos_24h: { [CARGA_HTML]: 2 },
      execucoes: [
        criarExecucao({ id: CARGA_HTML, motivo: CARGA_HTML, etapa: TEXTO_LONGO, viagens_detalhe: [CARGA_HTML, TEXTO_BIDI] }),
      ],
    };
    await abrirColeta({ ...rotasApi({ admin: true }), 'GET /api/saude': () => resposta(saude) });
    const tabela = await screen.findByRole('table', { name: 'Execuções da coleta' });
    expect(document.querySelector('main img')).toBeNull();
    expect(document.querySelector('main script')).toBeNull();
    expect(within(tabela).queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toContain(CARGA_HTML);
    expect(within(tabela).getAllByRole('cell')[2]).toHaveTextContent('erro interno na coleta');
  });
});
