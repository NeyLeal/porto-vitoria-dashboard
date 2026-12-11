import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  CARGA_HTML,
  criarAgora,
  criarAgoraMalicioso,
  erroApi,
  fetchPorRotas,
  resposta,
  rotasApi,
  TEXTO_BIDI,
  TEXTO_LONGO,
  urlDaEntrada,
} from '../fixtures/dados';
import { escolherNaLista } from './ajudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
  window.location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const CONTAGEM_PADRAO = '5 navios · 6 operações';

function montar(agora: unknown = criarAgora()) {
  vi.stubGlobal('fetch', fetchPorRotas({ ...rotasApi(), 'GET /api/agora': () => resposta(agora) }));
  return render(<App />);
}

function linhaDoNavio(nome: string): HTMLElement {
  const botao = screen.getByRole('button', { name: nome });
  const item = botao.closest('li');
  if (item === null) {
    throw new Error('linha do navio ausente');
  }
  return item;
}

describe('tela Agora', () => {
  it('mostra os três cartões de resumo do SCE', async () => {
    montar();
    const resumo = await screen.findByRole('list', { name: 'Resumo das operações' });
    expect(within(resumo).getByText('Em operação').previousSibling).toHaveTextContent('4');
    expect(within(resumo).getByText('Aguardando início').previousSibling).toHaveTextContent('1');
    expect(within(resumo).getByText('Encerradas (48 h)').previousSibling).toHaveTextContent('1');
    expect(screen.getByText(CONTAGEM_PADRAO)).toBeInTheDocument();
  });

  it('não mostra nada da Vports, de fila, de berços nem de agência', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const texto = document.body.textContent;
    expect(texto).not.toMatch(/Vports|Berços livres|Atracados|Na barra|Esperados|Agência|Fila/);
    expect(screen.queryByRole('link', { name: 'Fila' })).toBeNull();
  });

  it('mostra uma linha por navio, na ordem da API, com as duas operações de um mesmo navio juntas', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const lista = screen.getByRole('list', { name: 'Operações por navio' });
    const nomes = within(lista)
      .getAllByRole('button', { expanded: false })
      .map((botao) => botao.textContent);
    expect(nomes).toEqual(['ETHRA GOLD', 'GREEN KOTKA', 'MAR DO SUL', 'ARTEMIS', 'NORDIC SEA']);
    const kotka = linhaDoNavio('GREEN KOTKA');
    expect(within(kotka).getByText('2 operações')).toBeInTheDocument();
    expect(within(kotka).getAllByRole('progressbar')).toHaveLength(2);
    expect(within(kotka).getByText('Volume')).toBeInTheDocument();
    expect(within(kotka).getByText('Contêiner')).toBeInTheDocument();
  });

  it('mostra progresso em unidades e toneladas e o que falta', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const ethra = linhaDoNavio('ETHRA GOLD');
    expect(within(ethra).getByText('4.278 de 4.310 un · 9.500,5 de 9.605,0 t')).toBeInTheDocument();
    expect(within(ethra).getByText('faltam 32 un · 104,5 t')).toBeInTheDocument();
    expect(within(ethra).getByText('98,9%')).toBeInTheDocument();
    expect(within(linhaDoNavio('GREEN KOTKA')).getByText('15.400 de 15.400 un · 154.000,0 de 154.000,0 t')).toBeInTheDocument();
    expect(within(linhaDoNavio('NORDIC SEA')).getByText('Sem previsão')).toBeInTheDocument();
  });

  it('filtra por terminal, tipo e situação com contagem e estado vazio claro', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Terminal', 'Praia Mole');
    expect(screen.getByText('2 navios · 2 operações')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Tipo', 'Veículo');
    expect(screen.getByText('1 navio · 1 operação')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Situação', 'Encerrada');
    expect(screen.getByText('Nenhuma operação corresponde aos filtros.')).toBeInTheDocument();
    expect(screen.getByText('0 navios · 0 operações')).toBeInTheDocument();
  });

  it('filtra por operador, mostra a contagem e volta a Todos os operadores', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Operador', 'MULTILIFT');
    expect(screen.getByText('3 navios · 3 operações')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Terminal', 'Praia Mole');
    expect(screen.getByText('Nenhuma operação corresponde aos filtros.')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Terminal', 'Todos os terminais');
    await escolherNaLista(usuario, 'Operador', 'Todos os operadores');
    expect(screen.getByText(CONTAGEM_PADRAO)).toBeInTheDocument();
  });

  it('mostra mensagem quando a leitura não traz operações', async () => {
    const agora = criarAgora();
    agora['operacoes'] = [];
    montar(agora);
    expect(await screen.findByText('Nenhuma operação na última leitura do SCE.')).toBeInTheDocument();
  });

  it('mostra o rodapé com horário de Brasília e links seguros', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const rodape = screen.getByRole('contentinfo');
    expect(within(rodape).getByText('10/12/2026 20:40')).toBeInTheDocument();
    for (const link of within(rodape).getAllByRole('link')) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('mostra texto com HTML, bidi e textos longos como texto literal, sem criar elementos', async () => {
    const agora = criarAgoraMalicioso();
    ((agora['operacoes'] as Record<string, unknown>[])[1] as Record<string, unknown>)['produto'] = TEXTO_LONGO.slice(0, 120);
    const { container } = montar(agora);
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.getAllByText(CARGA_HTML).length).toBeGreaterThan(0);
    expect(screen.getByText(TEXTO_LONGO.slice(0, 120))).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: CARGA_HTML }));
    expect(container.textContent).toContain(`${CARGA_HTML} · `);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain(TEXTO_BIDI);
  });
});

describe('detalhe da operação', () => {
  it('abre com clique, mostra porões e produção e fecha com Esc devolvendo o foco', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    const botao = screen.getByRole('button', { name: 'ETHRA GOLD' });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    const detalhe = document.getElementById(botao.getAttribute('aria-controls') ?? '');
    expect(detalhe).not.toBeNull();
    const dentro = within(detalhe as HTMLElement);
    expect(dentro.getByText('Porão 1')).toBeInTheDocument();
    expect(dentro.getByText('HOUSTON · CHAPA GROSSA')).toBeInTheDocument();
    expect(dentro.getByText('Total geral')).toBeInTheDocument();
    expect(dentro.getByText(/detalhe lido às 20:38/)).toBeInTheDocument();
    const grade = dentro.getByRole('table', { name: 'Produção por dia e turno' });
    expect(within(grade).getAllByRole('row')).toHaveLength(4);
    expect(within(grade).getByText('73 un')).toBeInTheDocument();
    expect(within(grade).queryByText('99 un')).toBeNull();
    await usuario.keyboard('{Escape}');
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(botao).toHaveFocus();
  });

  it('abre e fecha pelo teclado com Enter e Espaço', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    const botao = screen.getByRole('button', { name: 'MAR DO SUL' });
    botao.focus();
    await usuario.keyboard('{Enter}');
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    await usuario.keyboard(' ');
    expect(botao).toHaveAttribute('aria-expanded', 'false');
  });

  it('mantém só um detalhe aberto por vez', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'ETHRA GOLD' }));
    await usuario.click(screen.getByRole('button', { name: 'ARTEMIS' }));
    expect(screen.getByRole('button', { name: 'ETHRA GOLD' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'ARTEMIS' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
  });

  it('mostra o detalhe das duas operações de um navio', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    await userEvent.setup().click(screen.getByRole('button', { name: 'GREEN KOTKA' }));
    expect(screen.getAllByRole('heading', { level: 5 })).toHaveLength(2);
  });

  it('avisa operação sem porões, sem produção e detalhe ainda não lido', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    await userEvent.setup().click(screen.getByRole('button', { name: 'MAR DO SUL' }));
    expect(screen.getByText('Esta operação não tem porões planejados.')).toBeInTheDocument();
    expect(screen.getByText('Sem produção.')).toBeInTheDocument();
    expect(screen.getByText(/detalhe ainda não lido/)).toBeInTheDocument();
  });

  it('mostra "Sem produção" no turno em que todos os valores são nulos', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    await userEvent.setup().click(screen.getByRole('button', { name: 'ARTEMIS' }));
    const grade = screen.getByRole('table', { name: 'Produção por dia e turno' });
    expect(within(grade).getByText('Sem produção')).toBeInTheDocument();
  });

  it('mostra o detalhe por porão ao focar o turno e ao clicar', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const usuario = userEvent.setup();
    await usuario.click(screen.getByRole('button', { name: 'ETHRA GOLD' }));
    const grade = screen.getByRole('table', { name: 'Produção por dia e turno' });
    const celula = within(grade).getByText('73 un').closest('button');
    expect(celula).not.toBeNull();
    const descricao = document.getElementById((celula as HTMLElement).getAttribute('aria-describedby') ?? '');
    expect(descricao).toHaveTextContent('Porão 1: 73 un · 112,8 t');
    expect(descricao).toHaveTextContent('Porão 31: sem produção');
    await usuario.click(celula as HTMLElement);
    expect(screen.getByText(/10\/12, turno 13h/, { selector: '.turno-detalhe' })).toBeInTheDocument();
  });
});

describe('faixa de atualização', () => {
  const estadoDaFaixa = (): HTMLElement =>
    within(screen.getByRole('region', { name: 'Atualização dos dados' })).getAllByRole('status')[0] as HTMLElement;

  it('mostra a hora da leitura do SCE e o tempo relativo fora da região de aviso', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const estado = estadoDaFaixa();
    expect(estado).toHaveTextContent('SCE lido às 20:40');
    expect(estado).not.toHaveTextContent('há 4 min');
    expect(screen.getByText('(há 4 min)')).toBeInTheDocument();
    expect(estado).toHaveAttribute('aria-live', 'polite');
    expect(estado).toHaveAttribute('aria-atomic', 'true');
    expect(screen.queryByText(/não foi atualizada/)).toBeNull();
  });

  it.each([
    ['sem_sessao', 'o acesso ao SCE expirou e o novo login não entrou'],
    ['login_recusado', 'o SCE recusou o login'],
    ['login_em_espera', 'novo login em espera por 30 min depois de uma recusa'],
    ['tempo_esgotado', 'o SCE demorou a responder'],
    ['http_status', 'o SCE respondeu com erro'],
    ['rede', 'sem conexão com o SCE'],
    ['layout_mudou', 'o formato da página do SCE mudou'],
    ['sem_credencial', 'falta a credencial de acesso ao SCE'],
    ['credencial_invalida', 'erro interno na coleta'],
    ['grande_demais', 'erro interno na coleta'],
    ['erro_interno', 'erro interno na coleta'],
    ['motivo_inventado', 'erro interno na coleta'],
    [null, 'erro interno na coleta'],
  ])('com o motivo %s o aviso diz: %s', async (motivo, texto) => {
    montar({ ...criarAgora(), fonte: 'falhou', motivo });
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.getByText(new RegExp(`A leitura do SCE não foi atualizada: ${texto}\\.$`))).toBeInTheDocument();
    expect(screen.getByText('Última leitura boa há 4 min.')).toBeInTheDocument();
    expect(screen.getByText('⚠')).toHaveAttribute('aria-hidden', 'true');
  });

  it('sem o campo motivo o aviso diz erro interno na coleta', async () => {
    montar({ ...criarAgora(), fonte: 'layout_mudou' });
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.getByText(/A leitura do SCE não foi atualizada: erro interno na coleta\./)).toBeInTheDocument();
  });

  it.each([
    [3, ' (3 tentativas seguidas)'],
    [12, ' (12 tentativas seguidas)'],
  ])('com %s falhas seguidas acrescenta o número de tentativas', async (falhas, sufixo) => {
    montar({ ...criarAgora(), fonte: 'falhou', motivo: 'rede', falhas_seguidas: falhas });
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.getByText(`sem conexão com o SCE${sufixo}.`, { exact: false })).toBeInTheDocument();
  });

  it.each([0, 1, 2])('com %s falhas seguidas não acrescenta tentativas', async (falhas) => {
    montar({ ...criarAgora(), fonte: 'falhou', motivo: 'rede', falhas_seguidas: falhas });
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.queryByText(/tentativas seguidas/)).toBeNull();
  });

  it('mostra "verificado às" em texto menor quando verificado_em existe', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const verificado = screen.getByText(/verificado às 20:42/);
    expect(verificado.tagName).toBe('SMALL');
  });

  it('não mostra "verificado às" sem verificado_em e segue sem erro sem os campos novos', async () => {
    const agora = criarAgora();
    delete agora['verificado_em'];
    montar(agora);
    await screen.findByText(CONTAGEM_PADRAO);
    expect(screen.queryByText(/verificado às/)).toBeNull();
    expect(screen.queryByText(/não foi atualizada/)).toBeNull();
  });

  it('recalcula o tempo relativo a cada minuto sem mudar o texto anunciado', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    montar();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const antes = estadoDaFaixa().textContent;
    expect(screen.getByText('(há 4 min)')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('(há 5 min)')).toBeInTheDocument();
    expect(estadoDaFaixa().textContent).toBe(antes);
  });

  it('busca /api/agora de novo a cada 60 segundos', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    const simulado = vi.fn(fetchPorRotas(rotasApi()));
    vi.stubGlobal('fetch', simulado);
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const chamadasAgora = (): number =>
      simulado.mock.calls.filter(([entrada]) => urlDaEntrada(entrada).endsWith('/api/agora')).length;
    expect(chamadasAgora()).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_000);
    });
    expect(chamadasAgora()).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(chamadasAgora()).toBe(2);
  });

  it('o botão Atualizar busca os dados de novo', async () => {
    const simulado = vi.fn(fetchPorRotas(rotasApi()));
    vi.stubGlobal('fetch', simulado);
    render(<App />);
    await screen.findByText(CONTAGEM_PADRAO);
    const chamadasAgora = (): number =>
      simulado.mock.calls.filter(([entrada]) => urlDaEntrada(entrada).endsWith('/api/agora')).length;
    const antes = chamadasAgora();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => {
      expect(chamadasAgora()).toBe(antes + 1);
    });
  });

  it('aparece também na tela Acessos', async () => {
    window.location.hash = '#/acessos';
    vi.stubGlobal('fetch', fetchPorRotas(rotasApi({ admin: true })));
    render(<App />);
    await screen.findByRole('heading', { name: 'Acessos' });
    expect(screen.getByRole('region', { name: 'Atualização dos dados' })).toBeInTheDocument();
  });
});

describe('estados de erro', () => {
  it('mostra erro com botão de repetir e carrega depois', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({ ...rotasApi(), 'GET /api/agora': () => new Response('x', { status: 500 }) }),
    );
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os dados do painel.');
    vi.stubGlobal('fetch', fetchPorRotas(rotasApi()));
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(CONTAGEM_PADRAO)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('mostra erro de rede com Tentar de novo', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () => {
          throw new TypeError('sem rede');
        },
      }),
    );
    render(<App />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('mostra a mensagem do 503 sem dados', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () => erroApi(503, 'sem_dados', 'Ainda não há dados. Tente em alguns minutos.'),
      }),
    );
    render(<App />);
    expect(await screen.findByText('Ainda não há dados. Tente em alguns minutos.')).toBeInTheDocument();
  });

  it('503 com motivo e última execução mostra o título e a última tentativa', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () =>
          resposta(
            {
              erro: 'sem_dados',
              mensagem: 'Ainda não há dados. Tente em alguns minutos.',
              motivo: 'login_recusado',
              falhas_seguidas: 12,
              ultima_execucao: '2026-12-11T10:05:00-03:00',
            },
            503,
          ),
      }),
    );
    render(<App />);
    expect(await screen.findByText('Ainda não há dados. Tente em alguns minutos.')).toBeInTheDocument();
    expect(
      screen.getByText('Última tentativa às 10:05: o SCE recusou o login (12 tentativas seguidas).'),
    ).toBeInTheDocument();
  });

  it('503 com motivo e sem última execução mostra Última tentativa sem horário', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () =>
          resposta({ erro: 'sem_dados', mensagem: 'Ainda não há dados.', motivo: 'rede', falhas_seguidas: 1 }, 503),
      }),
    );
    render(<App />);
    expect(await screen.findByText('Última tentativa: sem conexão com o SCE.')).toBeInTheDocument();
  });

  it('503 sem motivo mostra só o título', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () => resposta({ erro: 'sem_dados', mensagem: 'Ainda não há dados.', motivo: null }, 503),
      }),
    );
    render(<App />);
    expect(await screen.findByText('Ainda não há dados.')).toBeInTheDocument();
    expect(screen.queryByText(/Última tentativa/)).toBeNull();
  });

  it('503 com texto hostil no motivo mostra só o texto fixo', async () => {
    vi.stubGlobal(
      'fetch',
      fetchPorRotas({
        ...rotasApi(),
        'GET /api/agora': () =>
          resposta({ erro: 'sem_dados', mensagem: 'Sem dados.', motivo: CARGA_HTML, falhas_seguidas: 1 }, 503),
      }),
    );
    render(<App />);
    expect(await screen.findByText('Última tentativa: erro interno na coleta.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(CARGA_HTML);
    expect(document.querySelector('main img')).toBeNull();
  });

  it.each([1, 2, 4])('rejeita dados com versão %s', async (versao) => {
    montar({ ...criarAgora(), versao });
    expect(await screen.findByRole('alert')).toHaveTextContent('versão');
  });
});

describe('atualização periódica', () => {
  it('mantém os últimos dados bons quando a atualização falha', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    vi.stubGlobal('fetch', fetchPorRotas(rotasApi()));
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(CONTAGEM_PADRAO)).toBeInTheDocument();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sem rede')));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('mostrando a leitura do SCE de 10/12/2026 20:40');
    expect(screen.getByText(CONTAGEM_PADRAO)).toBeInTheDocument();
  });
});

describe('navegação', () => {
  it('mostra só a aba Agora para quem não é admin', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    const abas = within(screen.getByRole('navigation', { name: 'Telas' })).getAllByRole('link');
    expect(abas.map((aba) => aba.textContent)).toEqual(['Agora']);
    expect(screen.getByRole('link', { name: 'Agora' })).toHaveAttribute('aria-current', 'page');
  });

  it('mostra Agora, Acessos e Coleta para admin', async () => {
    vi.stubGlobal('fetch', fetchPorRotas(rotasApi({ admin: true })));
    render(<App />);
    await screen.findByText(CONTAGEM_PADRAO);
    const abas = within(screen.getByRole('navigation', { name: 'Telas' })).getAllByRole('link');
    expect(abas.map((aba) => aba.textContent)).toEqual(['Agora', 'Acessos', 'Coleta']);
  });

  it.each(['#/../../x', '#/linha-do-tempo', '#/historico', '#/fila', '#/acessos'])(
    'ignora o hash %s e volta para Agora',
    async (hash) => {
      window.location.hash = hash;
      montar();
      expect(await screen.findByRole('heading', { name: 'Agora' })).toBeInTheDocument();
    },
  );

  it('o link de pular leva o foco ao conteúdo sem mudar a tela', async () => {
    montar();
    await screen.findByText(CONTAGEM_PADRAO);
    await userEvent.setup().click(screen.getByRole('link', { name: 'Ir para o conteúdo' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('');
  });
});
