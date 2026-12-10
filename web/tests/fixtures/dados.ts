export const AGORA_ISO = '2026-12-09T14:00:00-03:00';
export const AGORA_MS = Date.parse(AGORA_ISO);

interface CargaExemplo {
  operacao: string;
  mercadoria: string;
  quantidade: number;
  unidade: string;
  embalagem: string;
}

function carga(operacao: string, mercadoria: string, quantidade: number): CargaExemplo {
  return { operacao, mercadoria, quantidade, unidade: 't', embalagem: 'Outras' };
}

function navio(campos: Record<string, unknown>): Record<string, unknown> {
  return {
    duv: null,
    situacao: 'atracado',
    atracacao: null,
    navio: null,
    bandeira: 'Brasil',
    comprimento_m: 146,
    calado_chegada: '5/5',
    calado_saida: '5/5',
    agencia: 'AGENCIA EXEMPLO',
    operador: 'OPERADOR EXEMPLO',
    cais: 'Vitoria',
    berco: null,
    terminal: 'Vitória',
    eta: null,
    chegada_barra: null,
    atracou_em: null,
    saida_prevista: null,
    progresso_pct: null,
    cargas: [],
    conferencias: [],
    ...campos,
  };
}

export function criarAgora(): Record<string, unknown> {
  return {
    versao: 2,
    coletado_em: '2026-12-09T13:30:00-03:00',
    fonte_atualizada_em: '2026-12-09T13:11:01-03:00',
    resumo: {
      atracados: 2,
      na_barra: 2,
      esperados: 3,
      bercos_disponiveis: 1,
      bercos_manutencao: 1,
      bercos_indisponiveis: 0,
    },
    navios: [
      navio({
        duv: '1001',
        situacao: 'atracado',
        navio: 'SAPURA TOPAZIO',
        berco: '103',
        terminal: 'Vitória',
        atracou_em: '2026-12-08T19:35:00-03:00',
        saida_prevista: '2026-12-11T17:00:00-03:00',
        progresso_pct: 40,
        cargas: [carga('desembarque', 'Carga Geral Offshore', 2000)],
      }),
      navio({
        duv: '1002',
        situacao: 'atracado',
        navio: 'MACAE',
        agencia: 'MSC DO BRASIL LTDA',
        operador: 'MULTILIFT OPERADOR PORTUÁRIO LTDA',
        berco: '102',
        terminal: 'TVV',
        atracou_em: '2026-12-09T07:00:00-03:00',
        saida_prevista: '2026-12-10T05:00:00-03:00',
        progresso_pct: 10,
        cargas: [carga('embarque', 'Celulose', 15400)],
      }),
      navio({
        duv: '1003',
        situacao: 'na_barra',
        navio: 'GRAN VIA',
        terminal: 'Capuaba',
        chegada_barra: '2026-12-09T08:00:00-03:00',
        cargas: [carga('desembarque', 'Fertilizante', 30000)],
      }),
      navio({
        duv: '1004',
        situacao: 'na_barra',
        navio: 'ATLANTIC STAR',
        operador: 'MULTILIFT LOGÍSTICA LTDA',
        terminal: 'TVV',
        chegada_barra: '2026-12-08T14:00:00-03:00',
        cargas: [carga('embarque', 'Celulose', 20000)],
      }),
      navio({
        duv: '1005',
        situacao: 'esperado',
        navio: 'ARTEMIS',
        terminal: 'Vitória',
        eta: '2026-12-10T06:00:00-03:00',
        cargas: [carga('desembarque', 'Carga Geral Offshore', 1500)],
      }),
      navio({
        duv: '1006',
        situacao: 'esperado',
        navio: 'NORDIC',
        terminal: 'Capuaba',
        eta: '2026-12-14T10:00:00-03:00',
        cargas: [carga('embarque', 'Café', 800)],
      }),
      navio({
        duv: '1007',
        situacao: 'esperado',
        navio: 'TARDIO',
        terminal: 'Capuaba',
        eta: '2026-12-20T10:00:00-03:00',
        cargas: [carga('embarque', 'Café', 500)],
      }),
    ],
    bercos: [
      { codigo: '101', nome: '101 - Vitória', porto: '1', terminal: 'Vitória', status: 'disponivel', navio: null, atracacao: null, carga_sentido: null, inicio: null, fim: null, motivo: null, observacao: null, x: null, y: null },
      { codigo: '102', nome: '102 - TVV', porto: '1', terminal: 'TVV', status: 'atracado', navio: 'MACAE', atracacao: '2165-0/2026', carga_sentido: null, inicio: '2026-12-09T07:00:00-03:00', fim: null, motivo: null, observacao: null, x: null, y: null },
      { codigo: '103', nome: '103 - Vitória', porto: '1', terminal: 'Vitória', status: 'atracado', navio: 'SAPURA TOPAZIO', atracacao: '2164-0/2026', carga_sentido: null, inicio: '2026-12-08T19:35:00-03:00', fim: null, motivo: null, observacao: null, x: null, y: null },
      { codigo: '104', nome: '104 - Capuaba', porto: '2', terminal: 'Capuaba', status: 'manutencao', navio: null, atracacao: null, carga_sentido: null, inicio: null, fim: null, motivo: 'Dragagem', observacao: null, x: null, y: null },
    ],
    agenda_bercos: [
      { berco: '102', inicio: '2026-12-09T07:00:00-03:00', fim: '2026-12-10T05:00:00-03:00', tipo: 'atracacao', descricao: 'MACAE' },
      { berco: '104', inicio: '2026-12-09T08:00:00-03:00', fim: '2026-12-11T08:00:00-03:00', tipo: 'manutencao', descricao: 'Dragagem' },
      { berco: '101', inicio: '2026-12-10T06:00:00-03:00', fim: '2026-12-12T06:00:00-03:00', tipo: 'atracacao', descricao: 'ARTEMIS' },
    ],
    fontes: { atracados: 'ok', barra: 'ok', esperados: 'ok', lineup: 'ok', bercos_agora: 'ok', bercos_agenda: 'ok', sce: 'ok' },
  };
}

export const VALORES_PROGRESSO = [0, 10, 59.6, 100, null] as const;

export function criarAgoraComProgressos(): Record<string, unknown> {
  const agora = criarAgora();
  const atracados = VALORES_PROGRESSO.map((valor, indice) =>
    navio({
      duv: `20${String(indice)}`,
      situacao: 'atracado',
      navio: `NAVIO PROGRESSO ${String(indice)}`,
      berco: `20${String(indice)}`,
      terminal: 'Vitória',
      atracou_em: '2026-12-09T07:00:00-03:00',
      saida_prevista: '2026-12-10T05:00:00-03:00',
      progresso_pct: valor,
      cargas: [carga('embarque', 'Celulose', 1000)],
    }),
  );
  agora['navios'] = [...atracados, ...(agora['navios'] as Record<string, unknown>[])];
  return agora;
}

interface MovimentacaoExemplo {
  unidade: string | null;
  total: number;
  movimentado: number;
  restante: number;
  progresso_pct: number;
  cargas: Record<string, unknown>[];
}

function cargaMovimentada(mercadoria: string, total: number, movimentado: number): Record<string, unknown> {
  return {
    mercadoria,
    operador: 'OPERADOR EXEMPLO',
    total,
    movimentado,
    restante: total - movimentado,
    progresso_pct: Math.round((movimentado / total) * 1000) / 10,
  };
}

export function movimentacaoExemplo(
  unidade: string | null,
  total: number,
  movimentado: number,
  cargas: Record<string, unknown>[] = [],
): MovimentacaoExemplo {
  return {
    unidade,
    total,
    movimentado,
    restante: total - movimentado,
    progresso_pct: Math.round((movimentado / total) * 1000) / 10,
    cargas,
  };
}

export const MOVIMENTACOES_EXEMPLO: Record<string, MovimentacaoExemplo | null> = {
  simples: movimentacaoExemplo('t', 9664, 7590, [cargaMovimentada('Celulose', 9664, 7590)]),
  varias: movimentacaoExemplo('t', 9664, 5764 + 1000, [
    cargaMovimentada('Celulose', 9664, 5764),
    cargaMovimentada('Carga Geral com um nome de mercadoria muito comprido para caber na célula da tabela', 3000, 1000),
  ]),
  concluida: movimentacaoExemplo('t', 4000, 4000),
  unidades: movimentacaoExemplo('un', 120, 45),
  semUnidade: movimentacaoExemplo(null, 500, 250),
  nula: null,
};

export function criarAgoraComMovimentacao(): Record<string, unknown> {
  const agora = criarAgora();
  const atracados = Object.entries(MOVIMENTACOES_EXEMPLO).map(([nome, movimentacao], indice) =>
    navio({
      duv: `30${String(indice)}`,
      situacao: 'atracado',
      navio: `NAVIO MOVIMENTACAO ${nome.toUpperCase()}`,
      berco: `30${String(indice)}`,
      terminal: 'Vitória',
      atracou_em: '2026-12-09T07:00:00-03:00',
      saida_prevista: '2026-12-10T05:00:00-03:00',
      progresso_pct: movimentacao === null ? 30 : movimentacao.progresso_pct,
      movimentacao,
      cargas: [carga('embarque', 'Celulose', 1000)],
    }),
  );
  agora['navios'] = [...atracados, ...(agora['navios'] as Record<string, unknown>[])];
  return agora;
}

export function criarAgoraComHorizontes(): Record<string, unknown> {
  const agora = criarAgora();
  const esperados = [
    ['2001', 'CHEGADA VINTE DIAS', '2026-12-29T14:00:00-03:00'],
    ['2002', 'CHEGADA QUARENTA E CINCO DIAS', '2027-01-23T14:00:00-03:00'],
    ['2003', 'CHEGADA NOVENTA DIAS', '2027-03-09T14:00:00-03:00'],
  ].map(([duv, nome, eta]) =>
    navio({
      duv,
      situacao: 'esperado',
      navio: nome,
      terminal: 'Capuaba',
      eta,
      cargas: [carga('embarque', 'Café', 300)],
    }),
  );
  agora['navios'] = [...(agora['navios'] as Record<string, unknown>[]), ...esperados];
  return agora;
}

export const VERIFICADO_ISO = '2026-12-09T13:50:00-03:00';

export function criarAgoraComVerificacao(verificadoEm: string | null = VERIFICADO_ISO): Record<string, unknown> {
  return { ...criarAgora(), verificado_em: verificadoEm };
}

export const CARGA_HTML = '<img src=x onerror=alert(1)>';

export function criarAgoraMalicioso(): Record<string, unknown> {
  const agora = criarAgora();
  const navios = agora['navios'] as Record<string, unknown>[];
  const primeiro = navios[0] as Record<string, unknown>;
  primeiro['navio'] = CARGA_HTML;
  primeiro['agencia'] = '<b>agencia</b>';
  primeiro['operador'] = '<script>alert(2)</script>';
  primeiro['cargas'] = [carga('desembarque', CARGA_HTML, 100)];
  const bercos = agora['bercos'] as Record<string, unknown>[];
  const ultimo = bercos[3] as Record<string, unknown>;
  ultimo['motivo'] = CARGA_HTML;
  ultimo['observacao'] = '<b>x</b>';
  const agenda = agora['agenda_bercos'] as Record<string, unknown>[];
  const evento = agenda[1] as Record<string, unknown>;
  evento['descricao'] = CARGA_HTML;
  return agora;
}

export const SENHA_FICTICIA = 'senha-ficticia-9X7';
export const USUARIO_FICTICIO = 'operador.exemplo';

export function criarSessao(admin = false, usuario = USUARIO_FICTICIO): Record<string, unknown> {
  return { usuario, admin, expira_em: '2026-12-10T02:00:00Z' };
}

export function criarAcessos(): Record<string, unknown>[] {
  return [
    { em: '2026-12-09T13:00:00-03:00', usuario: 'operador.exemplo', ip: '192.0.2.10', navegador: 'Navegador Exemplo 1.0', resultado: 'entrou' },
    { em: '2026-12-09T12:40:00-03:00', usuario: 'operador.exemplo', ip: '198.51.100.7', navegador: 'Navegador Exemplo 2.0', resultado: 'falhou' },
    { em: '2026-12-09T12:10:00-03:00', usuario: 'outro.exemplo', ip: '203.0.113.5', navegador: 'Navegador Exemplo 3.0', resultado: 'bloqueado' },
    { em: '2026-12-09T11:00:00-03:00', usuario: 'operador.exemplo', ip: '192.0.2.10', navegador: 'Navegador Exemplo 1.0', resultado: 'saiu' },
  ];
}

export function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
}

export function semCorpo(status = 204): Response {
  return new Response(null, { status });
}

export function erroApi(status: number, erro: string, mensagem: string): Response {
  return resposta({ erro, mensagem }, status);
}

export function urlDaEntrada(entrada: RequestInfo | URL): string {
  return entrada instanceof Request ? entrada.url : entrada instanceof URL ? entrada.href : entrada;
}

export function caminhoDaEntrada(entrada: RequestInfo | URL): string {
  return new URL(urlDaEntrada(entrada), 'http://localhost').pathname;
}

export type Manipulador = (entrada: RequestInfo | URL, init?: RequestInit) => Response | Promise<Response>;
export type Rotas = Record<string, unknown>;

export function fetchPorRotas(rotas: Record<string, Manipulador>): (entrada: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return (entrada, init) => {
    const url = new URL(urlDaEntrada(entrada), 'http://localhost');
    const metodo = (init?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase();
    const manipulador = rotas[`${metodo} ${url.pathname}`];
    if (manipulador === undefined) {
      return Promise.resolve(new Response('nao encontrado', { status: 404 }));
    }
    return Promise.resolve(manipulador(entrada, init));
  };
}

export function rotasApi(opcoes: { admin?: boolean; logado?: boolean } = {}): Record<string, Manipulador> {
  const admin = opcoes.admin ?? false;
  return {
    'GET /api/sessao': () => (opcoes.logado === false ? erroApi(401, 'nao_autenticado', 'Sessão inválida.') : resposta(criarSessao(admin))),
    'POST /api/login': () => semCorpo(),
    'POST /api/logout': () => semCorpo(),
    'GET /api/agora': () => resposta(criarAgora()),
    'GET /api/acessos': () => resposta({ acessos: criarAcessos() }),
  };
}
