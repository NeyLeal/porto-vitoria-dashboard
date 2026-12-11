import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { ListaFila, type LinhaFila } from '../../src/componentes/ListaFila';
import { validarFila } from '../../src/dados/validar';
import {
  AGORA_ISO,
  caminhoDaEntrada,
  CARGA_HTML,
  criarFila,
  erroApi,
  fetchPorRotas,
  navioFila,
  resposta,
  rotasApi,
  type Manipulador,
} from '../fixtures/dados';
import { escolherNaLista } from './ajudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
  window.location.hash = '#/fila';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function instalar(rotas: Record<string, Manipulador>) {
  const simulado = vi.fn(fetchPorRotas(rotas));
  vi.stubGlobal('fetch', simulado);
  return simulado;
}

function comFila(fila: unknown = criarFila()): Record<string, Manipulador> {
  return { ...rotasApi(), 'GET /api/fila': () => resposta(fila) };
}

function chamadasA(simulado: ReturnType<typeof instalar>, caminho: string): number {
  return simulado.mock.calls.filter(([entrada]) => caminhoDaEntrada(entrada) === caminho).length;
}

async function abrir(rotas: Record<string, Manipulador> = comFila()) {
  const simulado = instalar(rotas);
  render(<App />);
  await screen.findByRole('heading', { level: 2, name: 'Fila' });
  return simulado;
}

function nomes(lista: HTMLElement): (string | null)[] {
  return within(lista)
    .getAllByRole('button')
    .map((botao) => botao.textContent);
}

function linhasSemDuv(nomesNavios: string[]): LinhaFila[] {
  return validarFila({
    ...criarFila(),
    navios: nomesNavios.map((nome) => navioFila({ navio: nome, duv: null, eta: '2026-12-20T08:00:00-03:00' })),
  }).navios.map((navio) => ({ chave: JSON.stringify([navio.navio, navio.eta]), estavel: true, navio, tempo: '20/12/2026' }));
}

function listaDeTeste(linhas: LinhaFila[]) {
  return (
    <ListaFila
      linhas={linhas}
      situacao="esperado"
      rotuloTempo="Chegada prevista"
      comEspera={false}
      rotuloLista="Navios esperados"
      mensagemVazia="Nenhum navio"
    />
  );
}

describe('aba Fila', () => {
  it('mantém o detalhe do navio sem DUV após atualização com ordem invertida', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    const primeiro = navioFila({ navio: 'PRIMEIRO', duv: null });
    const segundo = navioFila({ navio: 'SEGUNDO', duv: null });
    let navios = [primeiro, segundo];
    instalar({ ...rotasApi(), 'GET /api/fila': () => resposta({ ...criarFila(), navios }) });
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole('button', { name: 'PRIMEIRO' }));
    navios = [segundo, primeiro];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(screen.getByRole('button', { name: 'PRIMEIRO' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'SEGUNDO' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('region', { name: 'Detalhe de PRIMEIRO' })).toBeInTheDocument();
  });

  it('mantém o detalhe no mesmo navio sem DUV após inverter a ordem', async () => {
    const usuario = userEvent.setup();
    const { rerender } = render(listaDeTeste(linhasSemDuv(['PRIMEIRO', 'SEGUNDO'])));
    await usuario.click(screen.getByRole('button', { name: 'PRIMEIRO' }));
    expect(screen.getByRole('region', { name: 'Detalhe de PRIMEIRO' })).toBeInTheDocument();
    rerender(listaDeTeste(linhasSemDuv(['SEGUNDO', 'PRIMEIRO'])));
    expect(screen.getByRole('button', { name: 'PRIMEIRO' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'SEGUNDO' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('region', { name: 'Detalhe de PRIMEIRO' })).toBeInTheDocument();
  });

  it('fecha o detalhe móvel ambíguo após atualização', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const usuario = userEvent.setup();
    const primeiro = linhasSemDuv(['IGUAL', 'IGUAL']).map((linha, indice) => ({ ...linha, chave: `${linha.chave}-${String(indice)}`, estavel: false }));
    const { rerender } = render(listaDeTeste(primeiro));
    await usuario.click(screen.getAllByRole('button', { name: 'IGUAL' })[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const segundo = linhasSemDuv(['IGUAL', 'IGUAL']).map((linha, indice) => ({ ...linha, chave: `${linha.chave}-${String(indice)}`, estavel: false }));
    rerender(listaDeTeste(segundo));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('não reabre o detalhe com a carga de outra visita após três leituras da fila', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    const primeiraVisita = navioFila({
      navio: 'IGUAL',
      duv: null,
      cargas: [{ operacao: 'embarque', mercadoria: 'PRIMEIRA CARGA' }],
    });
    const outraVisita = navioFila({
      navio: 'IGUAL',
      duv: null,
      cargas: [{ operacao: 'embarque', mercadoria: 'OUTRA CARGA' }],
    });
    let navios = [primeiraVisita];
    instalar({ ...rotasApi(), 'GET /api/fila': () => resposta({ ...criarFila(), navios }) });
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole('button', { name: 'IGUAL' }));
    expect(screen.getByRole('region', { name: 'Detalhe de IGUAL' })).toHaveTextContent('PRIMEIRA CARGA');

    navios = [primeiraVisita, outraVisita];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(screen.queryByRole('region', { name: 'Detalhe de IGUAL' })).toBeNull();

    navios = [outraVisita];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(screen.queryByRole('region', { name: 'Detalhe de IGUAL' })).toBeNull();
    const botao = screen.getByRole('button', { name: 'IGUAL' });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(botao);
    expect(screen.getByRole('region', { name: 'Detalhe de IGUAL' })).toHaveTextContent('OUTRA CARGA');
  });

  it('mantém Tab e Shift+Tab no detalhe móvel e Escape devolve o foco', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const usuario = userEvent.setup();
    render(listaDeTeste(linhasSemDuv(['NAVIO'])));
    const botao = screen.getByRole('button', { name: 'NAVIO' });
    await usuario.click(botao);
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByRole('heading', { name: 'Detalhe de NAVIO' })).toHaveFocus();
    await usuario.tab();
    expect(within(dialogo).getByRole('button', { name: 'Voltar' })).toHaveFocus();
    await usuario.tab({ shift: true });
    expect(within(dialogo).getByRole('button', { name: 'Voltar' })).toHaveFocus();
    await usuario.keyboard('{Escape}');
    expect(botao).toHaveFocus();
  });
  it('aparece para quem não é admin, depois de Agora, e abre pelo endereço direto', async () => {
    await abrir();
    const abas = within(screen.getByRole('navigation', { name: 'Telas' })).getAllByRole('link');
    expect(abas.map((aba) => aba.textContent)).toEqual(['Agora', 'Fila']);
    expect(screen.getByRole('link', { name: 'Fila' })).toHaveAttribute('aria-current', 'page');
  });

  it('busca /api/fila ao abrir com cookie do mesmo site e sem cache', async () => {
    const simulado = await abrir();
    await screen.findByText(/Fila da Vports recebida às/);
    const chamada = simulado.mock.calls.find(([entrada]) => caminhoDaEntrada(entrada) === '/api/fila');
    expect(chamada?.[1]).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store' });
  });

  it('mostra a faixa com a hora de recebimento', async () => {
    await abrir();
    expect(await screen.findByText(/Fila da Vports recebida às/)).toHaveTextContent('Fila da Vports recebida às 20:30');
    expect(screen.queryByText(/não é atualizada há mais de 90 minutos/)).toBeNull();
    expect(screen.queryByText(/Parte da fila pode estar desatualizada/)).toBeNull();
  });

  it('mostra os navios na barra pela maior espera, com horas e etiquetas de sentido', async () => {
    await abrir();
    const lista = await screen.findByRole('list', { name: 'Navios na barra com horas de espera' });
    expect(nomes(lista)).toEqual(['ESTRELA DO SUL', 'MAR DO NORTE']);
    const estrela = (await within(lista).findByRole('button', { name: 'ESTRELA DO SUL' })).closest('li') as HTMLElement;
    expect(estrela).toHaveTextContent('09/12/2026 20:45');
    expect(estrela).toHaveTextContent('24 h');
    expect(within(estrela).getByText('Na barra')).toBeInTheDocument();
    expect(within(estrela).getByText('Desembarque')).toBeInTheDocument();
    expect(estrela).toHaveTextContent('Praia Mole');
    expect(estrela).toHaveTextContent('CARVAO');
    expect(screen.getByText('2 navios na barra')).toBeInTheDocument();
  });

  it('mostra "Nenhum navio na barra agora." quando não há navio na barra', async () => {
    const fila = { ...criarFila(), navios: [navioFila({})] };
    await abrir(comFila(fila));
    expect(await screen.findByText('Nenhum navio na barra agora.')).toBeInTheDocument();
  });

  it('o período padrão é Tudo o que houver e lista todas as chegadas por previsão', async () => {
    await abrir();
    expect(await screen.findByRole('heading', { name: 'Todas as chegadas previstas' })).toBeInTheDocument();
    const lista = screen.getByRole('list', { name: 'Todos os navios esperados' });
    expect(nomes(lista)).toEqual(['ONDA ALTA', 'VENTO LESTE', 'MARE CHEIA', 'CABO FRIO']);
    expect(screen.getByText('4 navios previstos')).toBeInTheDocument();
  });

  it('troca o período, guarda a escolha no navegador e a repete na próxima abertura', async () => {
    const usuario = userEvent.setup();
    const { unmount } = (await (async () => {
      instalar(comFila());
      const resultado = render(<App />);
      await screen.findByRole('heading', { level: 2, name: 'Fila' });
      return resultado;
    })());
    await screen.findByRole('heading', { name: 'Todas as chegadas previstas' });
    await escolherNaLista(usuario, 'Período', 'Próximos 15 dias');
    expect(screen.getByRole('heading', { name: 'Chegadas previstas nos próximos 15 dias' })).toBeInTheDocument();
    expect(nomes(screen.getByRole('list', { name: 'Navios esperados nos próximos 15 dias' }))).toEqual(['ONDA ALTA', 'VENTO LESTE']);
    expect(window.localStorage.getItem('painel.fila.periodo')).toBe('15');
    unmount();
    instalar(comFila());
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Chegadas previstas nos próximos 15 dias' })).toBeInTheDocument();
  });

  it('mostra "Nenhuma chegada prevista" quando o período não tem navios', async () => {
    const fila = { ...criarFila(), navios: [navioFila({ eta: '2027-03-15T08:00:00-03:00' })] };
    const usuario = userEvent.setup();
    await abrir(comFila(fila));
    await screen.findByRole('heading', { name: 'Todas as chegadas previstas' });
    await escolherNaLista(usuario, 'Período', 'Próximos 7 dias');
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 7 dias.')).toBeInTheDocument();
  });

  it('mostra até quando há previsões e avisa quando o período passa disso', async () => {
    const fila = { ...criarFila(), navios: [navioFila({ eta: '2026-12-20T08:00:00-03:00' })] };
    const usuario = userEvent.setup();
    await abrir(comFila(fila));
    expect(await screen.findByText('Previsões disponíveis até 20/12 (9 dias).')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Período', 'Próximos 15 dias');
    expect(
      screen.getByText('Previsões disponíveis até 20/12 (9 dias). As previsões vão só até 20/12, antes do fim do período escolhido.'),
    ).toBeInTheDocument();
  });

  it('diz que não há previsões quando nenhum esperado tem data', async () => {
    await abrir(comFila({ ...criarFila(), navios: [navioFila({ eta: null })] }));
    expect(await screen.findByText('Não há previsões disponíveis.')).toBeInTheDocument();
  });

  it('filtra por operador e terminal nas duas seções, com contagem', async () => {
    const usuario = userEvent.setup();
    await abrir();
    await screen.findByText('6 navios');
    await escolherNaLista(usuario, 'Operador', 'OPERADOR DOIS');
    expect(screen.getByText('2 navios')).toBeInTheDocument();
    expect(nomes(screen.getByRole('list', { name: 'Navios na barra com horas de espera' }))).toEqual(['ESTRELA DO SUL']);
    expect(nomes(screen.getByRole('list', { name: 'Todos os navios esperados' }))).toEqual(['VENTO LESTE']);
    await escolherNaLista(usuario, 'Terminal', 'Capuaba');
    expect(screen.getByText('0 navios')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Terminal', 'Todos os terminais');
    expect(screen.getByText('2 navios')).toBeInTheDocument();
  });

  it('mantém na lista o operador escolhido que sumiu da leitura seguinte', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    let fila: unknown = criarFila();
    const simulado = instalar({ ...rotasApi(), 'GET /api/fila': () => resposta(fila) });
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole('button', { name: /^Operador/ }));
    fireEvent.click(screen.getByRole('option', { name: 'OPERADOR DOIS' }));
    fila = { ...criarFila(), navios: [navioFila({ navio: 'OUTRO', operador: 'OPERADOR UM' })] };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(2);
    expect(screen.getByRole('button', { name: /^Operador/ })).toHaveTextContent('OPERADOR DOIS');
    expect(screen.getByText('0 navios')).toBeInTheDocument();
    expect(screen.getByText('Nenhum navio na barra agora.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Operador/ }));
    expect(screen.getByRole('option', { name: 'OPERADOR DOIS' })).toBeInTheDocument();
  });

  it('abre o detalhe do navio por teclado, com bandeira, medidas, DUV, programação, berço e todas as cargas', async () => {
    const fila = {
      ...criarFila(),
      navios: [
        navioFila({
          navio: 'DETALHADO',
          berco: '202',
          cargas: [
            { operacao: 'embarque', mercadoria: 'CELULOSE', embalagem: 'FARDO', quantidade: 3000, unidade: 't' },
            { operacao: 'desembarque', mercadoria: 'SOJA', embalagem: null, quantidade: null, unidade: null },
          ],
        }),
      ],
    };
    const usuario = userEvent.setup();
    await abrir(comFila(fila));
    const botao = await screen.findByRole('button', { name: 'DETALHADO' });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    botao.focus();
    await usuario.keyboard('{Enter}');
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    const detalhe = screen.getByRole('region', { name: 'Detalhe de DETALHADO' });
    const campos = within(detalhe);
    expect(campos.getByText('Bandeira').nextSibling).toHaveTextContent('Panamá');
    expect(campos.getByText('Comprimento').nextSibling).toHaveTextContent('199 m');
    expect(campos.getByText('Calado de chegada').nextSibling).toHaveTextContent('10,5');
    expect(campos.getByText('DUV').nextSibling).toHaveTextContent('584402026');
    expect(campos.getByText('Programação').nextSibling).toHaveTextContent('2026058440');
    expect(campos.getByText('Berço').nextSibling).toHaveTextContent('202');
    const cargas = campos.getAllByRole('listitem');
    expect(cargas).toHaveLength(2);
    expect(cargas[0]).toHaveTextContent('EmbarqueCELULOSE · FARDO · 3.000 t');
    expect(cargas[1]).toHaveTextContent('DesembarqueSOJA');
    await usuario.keyboard('{Escape}');
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(botao).toHaveFocus();
  });

  it('avisa quando a fila está desatualizada e quando uma fonte falhou', async () => {
    await abrir(comFila({ ...criarFila(), desatualizada: true, fontes: { barra: 'ok', esperados: 'falhou', lineup: 'falhou' } }));
    expect(await screen.findByText('A fila não é atualizada há mais de 90 minutos.')).toBeInTheDocument();
    expect(screen.getByText('Parte da fila pode estar desatualizada (Vports: esperados, line-up).')).toBeInTheDocument();
  });

  it('mostra os textos da API só como texto', async () => {
    const fila = {
      ...criarFila(),
      navios: [navioFila({ navio: CARGA_HTML, agencia: CARGA_HTML, operador: CARGA_HTML, cargas: [{ operacao: null, mercadoria: CARGA_HTML }] })],
    };
    await abrir(comFila(fila));
    await screen.findByRole('button', { name: CARGA_HTML });
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('main a[href]')).toBeNull();
  });

  it('descarta o navio fora do limite, mantém os demais e avisa', async () => {
    const fila = { ...criarFila(), navios: [navioFila({ navio: 'BOM' }), navioFila({ navio: 'X'.repeat(201) })] };
    await abrir(comFila(fila));
    await screen.findByRole('button', { name: 'BOM' });
    expect(screen.getByText('1 navio com formato inesperado foi ocultado.')).toBeInTheDocument();
  });

  it('503 mostra a mensagem da API', async () => {
    await abrir({
      ...rotasApi(),
      'GET /api/fila': () => erroApi(503, 'sem_dados', 'A fila ainda não foi recebida. Tente em alguns minutos.'),
    });
    expect(await screen.findByText('A fila ainda não foi recebida. Tente em alguns minutos.')).toBeInTheDocument();
  });

  it('401 volta ao login com aviso de sessão expirada', async () => {
    await abrir({ ...rotasApi(), 'GET /api/fila': () => erroApi(401, 'nao_autenticado', 'Sessão inválida.') });
    expect(await screen.findByText('Sua sessão expirou. Entre de novo.')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('resposta fora do formato vira erro com botão de repetir', async () => {
    await abrir({ ...rotasApi(), 'GET /api/fila': () => resposta({ versao: 9, navios: [] }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a fila.');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('busca a cada 5 minutos, pausa com a página oculta e busca ao voltar', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    const simulado = instalar(comFila());
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 1000);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(2);
    const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(2);
    visibilidade.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chamadasA(simulado, '/api/fila')).toBe(3);
    visibilidade.mockRestore();
  });

  it('não busca /api/fila enquanto a aba Fila não está aberta', async () => {
    window.location.hash = '';
    const simulado = instalar(comFila());
    render(<App />);
    await screen.findByText('5 navios · 6 operações');
    expect(chamadasA(simulado, '/api/fila')).toBe(0);
  });
});
