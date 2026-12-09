import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import {
  AGORA_ISO,
  BASE_TESTE,
  CARGA_HTML,
  criarAgora,
  criarAgoraComHorizontes,
  criarAgoraComVerificacao,
  criarAgoraMalicioso,
  criarVisitas,
  fetchPorRotas,
  rotasCompletas,
  urlDaEntrada,
} from '../fixtures/dados';
import { abrirLista, botaoDaLista, escolherNaLista, pesquisarNaLista } from './ajudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA_ISO));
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
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Carregando dados');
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

  it('mostra a tabela de navios antes dos cartões de resumo e dos berços', async () => {
    montar();
    const resumo = await screen.findByRole('list', { name: 'Resumo da situação atual' });
    const tabela = screen.getByRole('table', { name: 'Navios por situação' });
    const bercos = screen.getByRole('heading', { name: 'Berços' });
    expect(tabela.compareDocumentPosition(resumo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(resumo.compareDocumentPosition(bercos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('mostra as colunas Agência e Operador com os valores de cada navio', async () => {
    montar();
    const tabela = await screen.findByRole('table', { name: 'Navios por situação' });
    const cabecalhos = within(tabela).getAllByRole('columnheader').map((celula) => celula.textContent);
    expect(cabecalhos.some((texto) => texto.startsWith('Agência'))).toBe(true);
    expect(cabecalhos.some((texto) => texto.startsWith('Operador'))).toBe(true);
    const linha = within(tabela).getByText('MACAE').closest('tr');
    expect(linha).toHaveTextContent('MSC DO BRASIL LTDA');
    expect(linha).toHaveTextContent('MULTILIFT OPERADOR PORTUÁRIO LTDA');
  });

  it('explica Agência e Operador em uma dica que abre ao clicar e fecha com Escape', async () => {
    montar();
    const tabela = await screen.findByRole('table', { name: 'Navios por situação' });
    const usuario = userEvent.setup();
    const dica = within(tabela).getByRole('button', { name: 'O que é Operador portuário' });
    expect(dica).toHaveAttribute('aria-expanded', 'false');
    const texto = document.getElementById(dica.getAttribute('aria-describedby') ?? '');
    expect(texto).toHaveTextContent('Empresa que faz a carga e a descarga do navio, por exemplo MULTILIFT.');
    expect(texto).not.toHaveClass('dica-aberta');
    await usuario.click(dica);
    expect(dica).toHaveAttribute('aria-expanded', 'true');
    expect(texto).toHaveClass('dica-aberta');
    await usuario.keyboard('{Escape}');
    expect(dica).toHaveAttribute('aria-expanded', 'false');
    const dicaAgencia = within(tabela).getByRole('button', { name: 'O que é Agência' });
    expect(document.getElementById(dicaAgencia.getAttribute('aria-describedby') ?? '')).toHaveTextContent(
      'Empresa que representa o navio no porto.',
    );
  });

  it('filtra por empresa escolhida na lista, por agência ou operador', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Empresa', 'MULTILIFT LOGÍSTICA LTDA');
    expect(screen.getByText('1 navio na lista')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Empresa', 'MSC DO BRASIL LTDA');
    expect(screen.getByText('1 navio na lista')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Empresa', 'Todas as empresas');
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
  });

  it('pesquisa a empresa sem diferenciar acento nem caixa, em agência e operador', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    const usuario = userEvent.setup();
    await pesquisarNaLista(usuario, 'Empresa', 'multilift LOGISTICA');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      'Todas as empresas',
      'MULTILIFT LOGÍSTICA LTDA',
    ]);
    await usuario.clear(screen.getByRole('combobox', { name: 'Pesquisar em Empresa' }));
    await usuario.type(screen.getByRole('combobox', { name: 'Pesquisar em Empresa' }), 'multilift');
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('trata o texto pesquisado na empresa como texto, sem erro nem elementos novos', async () => {
    const { container } = montar();
    await screen.findByText('7 navios na lista');
    const usuario = userEvent.setup();
    const pesquisa = await abrirLista(usuario, 'Empresa');
    await usuario.type(pesquisa, '(');
    expect(screen.getByText('Nenhum resultado para “(”.')).toBeInTheDocument();
    await usuario.clear(pesquisa);
    await usuario.type(pesquisa, '<img src=x onerror=alert(1)>');
    expect(screen.getByText('Nenhum resultado para “<img src=x onerror=alert(1)>”.')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('7 navios na lista')).toBeInTheDocument();
  });

  it('filtra por terminal, carga e sentido', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Terminal', 'TVV');
    expect(screen.getByText('2 navios na lista')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Tipo de carga', 'Celulose');
    await escolherNaLista(usuario, 'Sentido', 'desembarque');
    expect(screen.getByText('Nenhum navio corresponde aos filtros.')).toBeInTheDocument();
  });

  it('não tem texto de ajuda no filtro Empresa', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    expect(screen.queryByText('Busca por agência ou operador')).toBeNull();
    expect(document.querySelector('datalist')).toBeNull();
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

describe('faixa de atualização', () => {
  const estadoDaFaixa = (): HTMLElement => within(screen.getByRole('region', { name: 'Atualização dos dados' })).getAllByRole('status')[0] as HTMLElement;

  it('usa a hora da coleta quando o arquivo não traz verificação', async () => {
    montar();
    await screen.findByText('7 navios na lista');
    expect(estadoDaFaixa()).toHaveTextContent('Dados verificados às 13:30');
    expect(screen.getByText('(há 30 min)')).toBeInTheDocument();
    expect(screen.getByText('Vports atualizou às 13:11')).toBeInTheDocument();
  });

  it('mostra a hora da verificação e o tempo relativo fora da região de aviso', async () => {
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao() });
    await screen.findByText('7 navios na lista');
    const estado = estadoDaFaixa();
    expect(estado).toHaveTextContent('Dados verificados às 13:50');
    expect(estado).not.toHaveTextContent('há 10 min');
    expect(screen.getByText('(há 10 min)')).toBeInTheDocument();
    expect(estado).toHaveAttribute('aria-live', 'polite');
    expect(estado).toHaveAttribute('aria-atomic', 'true');
  });

  it('não avisa atraso com exatamente 60 minutos', async () => {
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T13:00:00-03:00') });
    await screen.findByText('7 navios na lista');
    expect(screen.queryByText(/Coleta atrasada/)).toBeNull();
  });

  it('avisa com texto e ícone quando a verificação tem mais de 60 minutos', async () => {
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T12:59:00-03:00') });
    await screen.findByText('7 navios na lista');
    expect(estadoDaFaixa()).toHaveTextContent('Coleta atrasada');
    expect(screen.getByText('(há 1 h 1 min)')).toBeInTheDocument();
  });

  it('recalcula o tempo relativo a cada minuto sem mudar o texto anunciado até o atraso', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao('2026-12-09T13:00:00-03:00') });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const estado = estadoDaFaixa();
    const textoInicial = estado.textContent;
    expect(textoInicial).toBe('Dados verificados às 13:00');
    expect(screen.getByText('(há 1 h)')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('(há 1 h 1 min)')).toBeInTheDocument();
    expect(estadoDaFaixa().textContent).toContain('Coleta atrasada');
  });

  it('mantém o texto anunciado igual enquanto só o tempo relativo muda', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AGORA_ISO));
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComVerificacao() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const antes = estadoDaFaixa().textContent;
    expect(screen.getByText('(há 10 min)')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('(há 11 min)')).toBeInTheDocument();
    expect(estadoDaFaixa().textContent).toBe(antes);
  });

  it('o botão Atualizar agora busca os dados de novo', async () => {
    const simulado = vi.fn(fetchPorRotas(rotasCompletas()));
    vi.stubGlobal('fetch', simulado);
    render(<App baseDados={BASE_TESTE} />);
    await screen.findByText('7 navios na lista');
    const chamadasAgora = (): number => simulado.mock.calls.filter(([entrada]) => urlDaEntrada(entrada).endsWith('agora.json')).length;
    const antes = chamadasAgora();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Atualizar agora' }));
    await waitFor(() => {
      expect(chamadasAgora()).toBe(antes + 1);
    });
  });

  it('aparece em todas as telas', async () => {
    window.location.hash = '#/historico';
    montar();
    await screen.findByRole('table', { name: 'Resumo por dia' });
    expect(screen.getByRole('region', { name: 'Atualização dos dados' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atualizar agora' })).toBeInTheDocument();
  });

  it('o botão Atualizar agora no Histórico busca o índice de novo', async () => {
    window.location.hash = '#/historico';
    const simulado = vi.fn(fetchPorRotas(rotasCompletas()));
    vi.stubGlobal('fetch', simulado);
    render(<App baseDados={BASE_TESTE} />);
    await screen.findByRole('table', { name: 'Resumo por dia' });
    const chamadasIndice = (): number => simulado.mock.calls.filter(([entrada]) => urlDaEntrada(entrada).endsWith('indice.json')).length;
    const antes = chamadasIndice();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Atualizar agora' }));
    await waitFor(() => {
      expect(chamadasIndice()).toBe(antes + 1);
    });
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
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  function tabelaDeChegadas(nome: string): HTMLElement {
    return screen.getByRole('table', { name: nome });
  }

  it('abre com Período em 30 dias, título, contagem e horizonte', async () => {
    window.location.hash = '#/fila';
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComHorizontes() });
    await screen.findByRole('table', { name: 'Navios esperados nos próximos 30 dias' });
    expect(screen.getByRole('heading', { name: 'Chegadas previstas nos próximos 30 dias' })).toBeInTheDocument();
    expect(botaoDaLista('Período')).toHaveTextContent('Próximos 30 dias');
    expect(screen.getByText('4 navios previstos')).toBeInTheDocument();
    expect(screen.getByText('Previsões disponíveis até 09/03 (90 dias).')).toBeInTheDocument();
  });

  it('oferece as cinco opções de período', async () => {
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('heading', { name: 'Fila' });
    await abrirLista(userEvent.setup(), 'Período');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
      'Próximos 7 dias',
      'Próximos 15 dias',
      'Próximos 30 dias',
      'Próximos 60 dias',
      'Tudo o que houver',
    ]);
  });

  it('troca o período e atualiza título, legenda, contagem e linhas', async () => {
    window.location.hash = '#/fila';
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComHorizontes() });
    await screen.findByRole('heading', { name: 'Fila' });
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Período', 'Próximos 7 dias');
    expect(screen.getByRole('heading', { name: 'Chegadas previstas nos próximos 7 dias' })).toBeInTheDocument();
    expect(within(tabelaDeChegadas('Navios esperados nos próximos 7 dias')).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('2 navios previstos')).toBeInTheDocument();
    await escolherNaLista(usuario, 'Período', 'Tudo o que houver');
    expect(screen.getByRole('heading', { name: 'Todas as chegadas previstas' })).toBeInTheDocument();
    expect(within(tabelaDeChegadas('Todos os navios esperados')).getAllByRole('row')).toHaveLength(7);
    expect(screen.getByText('6 navios previstos')).toBeInTheDocument();
  });

  it('guarda a escolha e a restaura ao reabrir a tela', async () => {
    window.location.hash = '#/fila';
    const { unmount } = montar();
    await screen.findByRole('heading', { name: 'Fila' });
    await escolherNaLista(userEvent.setup(), 'Período', 'Próximos 15 dias');
    expect(window.localStorage.getItem('painel.fila.periodo')).toBe('15');
    unmount();
    montar();
    await screen.findByRole('table', { name: 'Navios esperados nos próximos 15 dias' });
    expect(botaoDaLista('Período')).toHaveTextContent('Próximos 15 dias');
  });

  it('volta ao padrão de 30 dias quando o valor guardado é inválido', async () => {
    window.localStorage.setItem('painel.fila.periodo', '<img src=x>');
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('table', { name: 'Navios esperados nos próximos 30 dias' });
  });

  it('informa sem erro que as previsões acabam antes do fim do período escolhido', async () => {
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('heading', { name: 'Fila' });
    await escolherNaLista(userEvent.setup(), 'Período', 'Próximos 60 dias');
    expect(screen.getByText(/Previsões disponíveis até 20\/12 \(10 dias\)\./)).toBeInTheDocument();
    expect(screen.getByText(/As previsões vão só até 20\/12, antes do fim do período escolhido\./)).toBeInTheDocument();
    expect(screen.getByText('3 navios previstos')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sem esperados com eta, avisa que não há previsões e mostra a mensagem vazia do período', async () => {
    window.location.hash = '#/fila';
    const agora = criarAgora();
    agora['navios'] = (agora['navios'] as Record<string, unknown>[]).filter((navio) => navio['situacao'] !== 'esperado');
    montar({ ...rotasCompletas(), 'agora.json': agora });
    expect(await screen.findByText('Não há previsões disponíveis.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 30 dias.')).toBeInTheDocument();
    expect(screen.getByText('0 navios previstos')).toBeInTheDocument();
  });

  it('lista Todos os terminais e os terminais dos navios', async () => {
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('heading', { name: 'Fila' });
    await abrirLista(userEvent.setup(), 'Terminal');
    expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Todos os terminais', 'Capuaba', 'TVV', 'Vitória']);
  });

  it('filtra Na barra e as chegadas por terminal sem mudar o período', async () => {
    window.location.hash = '#/fila';
    montar({ ...rotasCompletas(), 'agora.json': criarAgoraComHorizontes() });
    await screen.findByRole('heading', { name: 'Fila' });
    await escolherNaLista(userEvent.setup(), 'Terminal', 'Capuaba');
    const barra = screen.getByRole('table', { name: 'Navios na barra com horas de espera' });
    expect(within(barra).getAllByRole('row')).toHaveLength(2);
    expect(within(barra).getByText('GRAN VIA')).toBeInTheDocument();
    expect(screen.getByText('1 navio na barra')).toBeInTheDocument();
    expect(within(tabelaDeChegadas('Navios esperados nos próximos 30 dias')).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText('3 navios previstos')).toBeInTheDocument();
    expect(botaoDaLista('Período')).toHaveTextContent('Próximos 30 dias');
  });

  it('combina Terminal e Empresa nas duas tabelas', async () => {
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('heading', { name: 'Fila' });
    const usuario = userEvent.setup();
    await escolherNaLista(usuario, 'Terminal', 'TVV');
    await escolherNaLista(usuario, 'Empresa', 'MULTILIFT LOGÍSTICA LTDA');
    const barra = screen.getByRole('table', { name: 'Navios na barra com horas de espera' });
    expect(within(barra).getAllByRole('row')).toHaveLength(2);
    expect(within(barra).getByText('ATLANTIC STAR')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 30 dias.')).toBeInTheDocument();
  });

  it('lista a barra por espera e as chegadas dos próximos 30 dias', async () => {
    window.location.hash = '#/fila';
    montar();
    const barra = await screen.findByRole('table', { name: 'Navios na barra com horas de espera' });
    const linhas = within(barra).getAllByRole('row');
    expect(linhas).toHaveLength(3);
    expect(linhas[1]).toHaveTextContent('ATLANTIC STAR');
    expect(linhas[1]).toHaveTextContent('24 h');
    expect(linhas[2]).toHaveTextContent('GRAN VIA');
    expect(linhas[2]).toHaveTextContent('6 h');
    const chegadas = screen.getByRole('table', { name: 'Navios esperados nos próximos 30 dias' });
    expect(within(chegadas).getAllByRole('row')).toHaveLength(4);
    expect(within(chegadas).getByText('TARDIO')).toBeInTheDocument();
  });

  it('mostra Agência e Operador nas duas tabelas', async () => {
    window.location.hash = '#/fila';
    montar();
    const barra = await screen.findByRole('table', { name: 'Navios na barra com horas de espera' });
    expect(within(barra).getByRole('button', { name: 'O que é Agência' })).toBeInTheDocument();
    expect(within(barra).getByRole('button', { name: 'O que é Operador portuário' })).toBeInTheDocument();
    expect(within(barra).getByText('ATLANTIC STAR').closest('tr')).toHaveTextContent('MULTILIFT LOGÍSTICA LTDA');
    const chegadas = screen.getByRole('table', { name: 'Navios esperados nos próximos 30 dias' });
    expect(within(chegadas).getByRole('button', { name: 'O que é Operador portuário' })).toBeInTheDocument();
  });

  it('filtra as duas tabelas pela empresa', async () => {
    window.location.hash = '#/fila';
    montar();
    await screen.findByRole('table', { name: 'Navios na barra com horas de espera' });
    await escolherNaLista(userEvent.setup(), 'Empresa', 'MULTILIFT LOGÍSTICA LTDA');
    const barra = screen.getByRole('table', { name: 'Navios na barra com horas de espera' });
    expect(within(barra).getAllByRole('row')).toHaveLength(2);
    expect(within(barra).getByText('ATLANTIC STAR')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 30 dias.')).toBeInTheDocument();
    expect(screen.getByText('1 navio na barra')).toBeInTheDocument();
    expect(screen.getByText('0 navios previstos')).toBeInTheDocument();
  });

  it('mostra mensagem quando não há navios na barra', async () => {
    window.location.hash = '#/fila';
    const agora = criarAgora();
    agora['navios'] = [];
    montar({ ...rotasCompletas(), 'agora.json': agora });
    expect(await screen.findByText('Nenhum navio na barra agora.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma chegada prevista para os próximos 30 dias.')).toBeInTheDocument();
  });
});

describe('tela Linha do tempo', () => {
  it('mostra só a tabela de ocupação, sem gráfico', async () => {
    window.location.hash = '#/linha-do-tempo';
    const { container } = montar();
    const tabela = await screen.findByRole('table', { name: 'Ocupação dos berços' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(5);
    expect(within(tabela).getByText('Manutenção')).toBeInTheDocument();
    expect(within(tabela).getAllByText('Atracado')).toHaveLength(2);
    expect(within(tabela).getByText('Atracação programada')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(/Ver como tabela/)).toBeNull();
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('mostra agência e operador e filtra pela empresa', async () => {
    window.location.hash = '#/linha-do-tempo';
    montar();
    const tabela = await screen.findByRole('table', { name: 'Ocupação dos berços' });
    expect(within(tabela).getByText('MACAE').closest('tr')).toHaveTextContent('MULTILIFT OPERADOR PORTUÁRIO LTDA');
    await escolherNaLista(userEvent.setup(), 'Empresa', 'MULTILIFT OPERADOR PORTUÁRIO LTDA');
    const filtrada = screen.getByRole('table', { name: 'Ocupação dos berços' });
    expect(within(filtrada).getAllByRole('row')).toHaveLength(2);
    expect(within(filtrada).getByText('MACAE')).toBeInTheDocument();
  });

  it('avisa quando nenhuma ocupação é dessa empresa', async () => {
    window.location.hash = '#/linha-do-tempo';
    montar();
    await screen.findByRole('table', { name: 'Ocupação dos berços' });
    await escolherNaLista(userEvent.setup(), 'Empresa', 'MULTILIFT LOGÍSTICA LTDA');
    expect(screen.getByText('Nenhuma ocupação para essa empresa.')).toBeInTheDocument();
  });

  it('mostra estado vazio sem agenda', async () => {
    window.location.hash = '#/linha-do-tempo';
    const agora = criarAgora();
    agora['navios'] = [];
    agora['agenda_bercos'] = [];
    montar({ ...rotasCompletas(), 'agora.json': agora });
    expect(await screen.findByText('Nenhuma ocupação programada na última coleta.')).toBeInTheDocument();
  });
});

describe('tela Histórico', () => {
  it('mostra o resumo por dia em tabela, sem gráficos', async () => {
    window.location.hash = '#/historico';
    montar();
    const tabela = await screen.findByRole('table', { name: 'Resumo por dia' });
    const linhas = within(tabela).getAllByRole('row');
    expect(linhas).toHaveLength(4);
    expect(linhas[1]).toHaveTextContent('09/12/2026');
    expect(linhas[3]).toHaveTextContent('07/12/2026');
    expect(linhas[1]).toHaveTextContent('40%');
    expect(linhas[3]).toHaveTextContent('32.000');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('lista as visitas com agência, operador e toneladas', async () => {
    window.location.hash = '#/historico';
    montar();
    const tabela = await screen.findByRole('table', { name: 'Visitas' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(4);
    const linha = within(tabela).getByText('NAVIO DOIS').closest('tr');
    expect(linha).toHaveTextContent('MULTILIFT OPERADOR PORTUÁRIO LTDA');
    expect(linha).toHaveTextContent('15.000');
    expect(within(tabela).getByRole('button', { name: 'O que é Agência' })).toBeInTheDocument();
  });

  it('filtra as visitas por empresa e avisa que o resumo por dia não muda', async () => {
    window.location.hash = '#/historico';
    montar();
    await screen.findByRole('table', { name: 'Visitas' });
    await escolherNaLista(userEvent.setup(), 'Empresa', 'MULTILIFT OPERADOR PORTUÁRIO LTDA');
    const visitas = screen.getByRole('table', { name: 'Visitas' });
    expect(within(visitas).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('Os filtros de terminal, carga, sentido e empresa valem só para as visitas.')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Resumo por dia' })).getAllByRole('row')).toHaveLength(4);
  });

  it('diz que o filtro é a causa quando nenhuma visita combina', async () => {
    window.location.hash = '#/historico';
    montar();
    await screen.findByRole('table', { name: 'Visitas' });
    await escolherNaLista(userEvent.setup(), 'Terminal', 'Vitória');
    await escolherNaLista(userEvent.setup(), 'Empresa', 'MULTILIFT OPERADOR PORTUÁRIO LTDA');
    expect(screen.getByText('Nenhuma visita para esses filtros neste período.')).toBeInTheDocument();
  });

  it('mostra estados vazios claros quando o índice não tem arquivos', async () => {
    window.location.hash = '#/historico';
    montar({ ...rotasCompletas(), 'indice.json': { versao: 1, visitas: [], bercos: [], diario: [] } });
    expect(
      await screen.findByText('Ainda não há resumo diário neste período. Os dias aparecem aqui depois de cada dia de coleta.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Nenhuma visita neste período.')).toBeInTheDocument();
  });

  it('limita a lista de visitas e informa quantas são mostradas', async () => {
    window.location.hash = '#/historico';
    const base = (criarVisitas()['visitas'] as Record<string, unknown>[])[0] as Record<string, unknown>;
    const muitas = Array.from({ length: 305 }, (_, indice) => ({ ...base, duv: String(indice), navio: `NAVIO ${String(indice)}` }));
    montar({ ...rotasCompletas(), 'visitas/2026-12.json': { versao: 1, mes: '2026-12', visitas: muitas } });
    const tabela = await screen.findByRole('table', { name: 'Visitas' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(301);
    expect(screen.getByText('Mostrando as 300 visitas mais recentes de 305.')).toBeInTheDocument();
  });

  it('mostra texto com HTML das visitas como texto literal', async () => {
    window.location.hash = '#/historico';
    const visitas = criarVisitas();
    const primeira = (visitas['visitas'] as Record<string, unknown>[])[0] as Record<string, unknown>;
    primeira['navio'] = CARGA_HTML;
    primeira['agencia'] = '<b>x</b>';
    const { container } = montar({ ...rotasCompletas(), 'visitas/2026-12.json': visitas });
    await screen.findByRole('table', { name: 'Visitas' });
    expect(screen.getByText(CARGA_HTML)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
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
    await screen.findByRole('table', { name: 'Resumo por dia' });
    await escolherNaLista(userEvent.setup(), 'Período', 'Todo o histórico');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Período/ })).toHaveTextContent('Todo o histórico');
    });
    expect(await screen.findByRole('table', { name: 'Resumo por dia' })).toBeInTheDocument();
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
