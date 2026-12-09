import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { AGORA_ISO, BASE_TESTE, CARGA_HTML, criarAgora, criarAgoraMalicioso, fetchPorRotas, rotasCompletas } from '../fixtures/dados';

const capturas = vi.hoisted(() => ({ opcoes: [] as unknown[] }));

vi.mock('../../src/graficos/Grafico', () => ({
  Grafico: ({ opcao, descricao }: { opcao: unknown; descricao: string }) => {
    capturas.opcoes.push(opcao);
    return <div role="img" aria-label={descricao} />;
  },
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
  capturas.opcoes.length = 0;
  window.location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function montar(rotas = rotasCompletas()) {
  vi.stubGlobal('fetch', fetchPorRotas(rotas));
  return render(<App baseDados={BASE_TESTE} />);
}

describe('tela Agora', () => {
  it('mostra o resumo, os berços e a lista de navios', async () => {
    montar();
    expect(screen.getByRole('status')).toHaveTextContent('Carregando dados');
    const resumo = await screen.findByRole('list', { name: 'Resumo da situação atual' });
    expect(within(resumo).getByText('Atracados').previousSibling).toHaveTextContent('2');
    expect(within(resumo).getByText('Na barra').previousSibling).toHaveTextContent('2');
    expect(within(resumo).getByText('Esperados').previousSibling).toHaveTextContent('3');
    expect(within(resumo).getByText('Berços livres').previousSibling).toHaveTextContent('1');
    expect(screen.getByText('1 fora de operação')).toBeInTheDocument();
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
    const tabela = screen.getByRole('table', { name: 'Navios por situação' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(8);
    expect(within(tabela).getByText('SAPURA TOPAZIO')).toBeInTheDocument();
  });

  it('filtra por terminal', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    await userEvent.setup().selectOptions(screen.getByLabelText('Terminal'), 'TVV');
    expect(screen.getByText('2 navios na lista')).toBeInTheDocument();
    await userEvent.setup().selectOptions(screen.getByLabelText('Tipo de carga'), 'Celulose');
    await userEvent.setup().selectOptions(screen.getByLabelText('Sentido'), 'desembarque');
    expect(screen.getByText('Nenhum navio corresponde aos filtros.')).toBeInTheDocument();
  });

  it('mostra o rodapé com horário de Brasília e links seguros', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    const rodape = screen.getByRole('contentinfo');
    expect(within(rodape).getByText('09/12/2026 13:30')).toBeInTheDocument();
    for (const link of within(rodape).getAllByRole('link')) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('avisa quando uma fonte não foi atualizada', async () => {
    const agora = criarAgora();
    agora['fontes'] = { atracados: 'ok', barra: 'falhou', lineup: 'layout_mudou' };
    montar({ ...rotasCompletas(), 'agora.json': agora });
    await screen.findByText('7 navios na lista');
    expect(screen.getByText(/as fontes barra, lineup não foram atualizadas/)).toBeInTheDocument();
  });

  it('mostra texto com HTML como texto literal, sem criar elementos', async () => {
    const { container } = montar({ ...rotasCompletas(), 'agora.json': criarAgoraMalicioso() });
    await screen.findByText('7 navios na lista');
    expect(screen.getAllByText(CARGA_HTML).length).toBeGreaterThan(0);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });
});

describe('estados de erro', () => {
  it('mostra erro com botão de repetir e carrega depois', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('x', { status: 500 })));
    render(<App baseDados={BASE_TESTE} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os dados do painel.');
    vi.stubGlobal('fetch', fetchPorRotas(rotasCompletas()));
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('7 navios na lista')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rejeita dados com versão desconhecida', async () => {
    montar({ ...rotasCompletas(), 'agora.json': { ...criarAgora(), versao: 2 } });
    expect(await screen.findByRole('alert')).toHaveTextContent('versão');
  });
});

describe('atualização periódica', () => {
  it('mantém os últimos dados bons quando a atualização falha', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    const boa = fetchPorRotas(rotasCompletas());
    vi.stubGlobal('fetch', boa);
    render(<App baseDados={BASE_TESTE} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sem rede')));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('mostrando os dados da coleta de 09/12/2026 13:30');
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
  });
});

describe('tela Fila', () => {
  it('lista a barra por espera e as chegadas dos próximos 7 dias', async () => {
    window.location.hash = '#/fila';
    montar();
    const barra = await screen.findByRole('table', { name: 'Navios na barra com horas de espera' });
    const linhas = within(barra).getAllByRole('row');
    expect(linhas).toHaveLength(3);
    expect(linhas[1]).toHaveTextContent('ATLANTIC STAR');
    expect(linhas[1]).toHaveTextContent('24 h');
    expect(linhas[2]).toHaveTextContent('GRAN VIA');
    expect(linhas[2]).toHaveTextContent('6 h');
    const chegadas = screen.getByRole('table', { name: 'Navios esperados nos próximos 7 dias' });
    expect(within(chegadas).getAllByRole('row')).toHaveLength(3);
    expect(within(chegadas).queryByText('TARDIO')).toBeNull();
  });

  it('mostra mensagem quando não há navios na barra', async () => {
    window.location.hash = '#/fila';
    const agora = criarAgora();
    agora['navios'] = [];
    montar({ ...rotasCompletas(), 'agora.json': agora });
    expect(await screen.findByText('Nenhum navio na barra agora.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 7 dias.')).toBeInTheDocument();
  });
});

describe('tela Linha do tempo', () => {
  it('traz o gráfico e a tabela equivalente', async () => {
    window.location.hash = '#/linha-do-tempo';
    montar();
    expect(await screen.findByRole('img', { name: /Gráfico de linha do tempo/ })).toBeInTheDocument();
    const tabela = screen.getByRole('table', { name: 'Ocupação dos berços (tabela)' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(5);
    expect(within(tabela).getByText('Manutenção')).toBeInTheDocument();
    expect(capturas.opcoes.length).toBeGreaterThan(0);
  });

  it('mostra estado vazio sem agenda', async () => {
    window.location.hash = '#/linha-do-tempo';
    const agora = criarAgora();
    agora['navios'] = [];
    agora['agenda_bercos'] = [];
    montar({ ...rotasCompletas(), 'agora.json': agora });
    expect(await screen.findByText('Nenhuma ocupação programada.')).toBeInTheDocument();
  });
});

describe('tela Histórico', () => {
  it('mostra indicadores do resumo diário e gráficos com tabela', async () => {
    window.location.hash = '#/historico';
    montar();
    expect(await screen.findByText('Indicadores lidos do resumo diário do período.')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Toneladas por mercadoria (tabela)' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Ocupação por berço (tabela)' })).toBeInTheDocument();
    expect(screen.getAllByRole('img').length).toBeGreaterThanOrEqual(4);
  });

  it('calcula a partir das visitas quando há filtro de categoria', async () => {
    window.location.hash = '#/historico';
    montar();
    await screen.findByText('Indicadores lidos do resumo diário do período.');
    await userEvent.setup().selectOptions(screen.getByLabelText('Terminal'), 'TVV');
    expect(await screen.findByText('Indicadores calculados a partir das visitas de navios do período.')).toBeInTheDocument();
  });

  it('mostra estado vazio quando o índice não tem arquivos', async () => {
    window.location.hash = '#/historico';
    montar({ ...rotasCompletas(), 'indice.json': { versao: 1, visitas: [], bercos: [], diario: [] } });
    expect(await screen.findByText('O histórico ainda não tem dados.')).toBeInTheDocument();
  });

  it('mostra erro com repetição quando o índice falha', async () => {
    window.location.hash = '#/historico';
    const rotas = rotasCompletas();
    delete rotas['indice.json'];
    montar(rotas);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o histórico.');
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('troca o período e busca de novo', async () => {
    window.location.hash = '#/historico';
    montar();
    await screen.findByText('Indicadores lidos do resumo diário do período.');
    await userEvent.setup().selectOptions(screen.getByLabelText('Período'), 'todo');
    await waitFor(() => {
      expect(screen.getByLabelText('Período')).toHaveValue('todo');
    });
    expect(await screen.findByText('Indicadores lidos do resumo diário do período.')).toBeInTheDocument();
  });
});

describe('navegação', () => {
  it('troca de tela pelo hash e marca a aba atual', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    expect(screen.getByRole('link', { name: 'Agora' })).toHaveAttribute('aria-current', 'page');
    act(() => {
      window.location.hash = '#/fila';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByRole('heading', { name: 'Fila' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fila' })).toHaveAttribute('aria-current', 'page');
  });

  it('ignora hash desconhecido e volta para Agora', async () => {
    window.location.hash = '#/../../x';
    montar();
    expect(await screen.findByRole('heading', { name: 'Agora' })).toBeInTheDocument();
  });

  it('o link de pular leva o foco ao conteúdo sem mudar a tela', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    await userEvent.setup().click(screen.getByRole('link', { name: 'Ir para o conteúdo' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('');
  });
});
