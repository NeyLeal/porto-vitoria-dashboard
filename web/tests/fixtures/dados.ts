export const AGORA_ISO = '2026-12-10T20:45:00-03:00';
export const AGORA_MS = Date.parse(AGORA_ISO);
export const LIDO_EM_ISO = '2026-12-10T20:40:12-03:00';
export const VERIFICADO_ISO = '2026-12-10T20:42:00-03:00';
export const DETALHE_LIDO_ISO = '2026-12-10T20:38:00-03:00';

type Registro = Record<string, unknown>;

export function operacao(campos: Registro): Registro {
  return {
    viagem: '9000',
    navio: 'NAVIO EXEMPLO',
    nome_sce: 'NAVIO EXEMPLO',
    tipo: 'volume',
    produto: 'FIO MAQUINA',
    operador: 'MULTILIFT',
    berco: '202',
    terminal: 'Capuaba',
    inicio: '2026-12-08',
    situacao: 'em_operacao',
    encerrada: false,
    detalhe_lido_em: DETALHE_LIDO_ISO,
    ultima_requisicao: '10/12/2026 - 01h',
    previsto: { unidades: 100, kg: 200000 },
    realizado: { unidades: 50, kg: 100000 },
    saldo: { unidades: 50, kg: 100000 },
    progresso_pct: 50,
    poroes: [],
    producao: [],
    ...campos,
  };
}

export const OPERACAO_CONTRATO: Registro = {
  viagem: '8286',
  navio: 'ETHRA GOLD',
  nome_sce: 'ETHRA GOLD',
  tipo: 'volume',
  produto: 'FIO MAQUINA',
  operador: 'MULTILIFT',
  berco: '202',
  terminal: 'Capuaba',
  inicio: '2026-12-08',
  situacao: 'em_operacao',
  encerrada: false,
  detalhe_lido_em: DETALHE_LIDO_ISO,
  ultima_requisicao: '10/12/2026 - 01h',
  previsto: { unidades: 4310, kg: 9605028 },
  realizado: { unidades: 4278, kg: 9500545 },
  saldo: { unidades: 32, kg: 104483 },
  progresso_pct: 98.91,
  poroes: [
    { porao: '1', porto_destino: 'HOUSTON', carga: 'CHAPA GROSSA', planejado_kg: 4997000, conferido_kg: 1074676, saldo_kg: 3922324 },
    { porao: '2', porto_destino: 'HOUSTON', carga: 'FIO MAQUINA', planejado_kg: 4608028, conferido_kg: 8425869, saldo_kg: -3817841 },
  ],
  producao: [
    { data: '2026-12-10', periodo: '13h', porao: '1', unidades: 73, kg: 112818 },
    { data: '2026-12-10', periodo: '13h', porao: '31', unidades: null, kg: null },
    { data: '2026-12-10', periodo: '07h', porao: '2', unidades: 40, kg: 60000 },
    { data: '2026-12-09', periodo: '19h', porao: '1', unidades: 20, kg: 30000 },
    { data: '2026-12-09', periodo: '01h', porao: '2', unidades: 10, kg: 15000 },
    { data: '2026-12-08', periodo: '13h', porao: '1', unidades: 5, kg: 7500 },
    { data: '2026-12-07', periodo: '13h', porao: '1', unidades: 99, kg: 99000 },
  ],
};

export function criarOperacoes(): Registro[] {
  return [
    structuredClone(OPERACAO_CONTRATO),
    operacao({
      viagem: '8300',
      navio: 'GREEN KOTKA',
      nome_sce: 'GREEN KOTKA VOY 12',
      tipo: 'volume',
      produto: 'CELULOSE',
      operador: 'PORTMAC',
      berco: '203',
      terminal: 'Praia Mole',
      previsto: { unidades: 1000, kg: 288000 },
      realizado: { unidades: 400, kg: 115200 },
      saldo: { unidades: 600, kg: 172800 },
      progresso_pct: 40,
      poroes: [
        { porao: '1', porto_destino: 'ROTTERDAM', carga: 'CELULOSE', planejado_kg: 288000, conferido_kg: 115200, saldo_kg: 172800 },
      ],
      producao: [{ data: '2026-12-10', periodo: '07h', porao: '1', unidades: 100, kg: 28800 }],
    }),
    operacao({
      viagem: '8301',
      navio: 'GREEN KOTKA',
      nome_sce: 'GREEN KOTKA (TVV 55)',
      tipo: 'conteiner',
      produto: 'CONTEINER',
      operador: 'TVV',
      berco: '101',
      terminal: 'TVV',
      previsto: { unidades: 15400, kg: 154000000 },
      realizado: { unidades: 15400, kg: 154000000 },
      saldo: { unidades: 0, kg: 0 },
      progresso_pct: 100,
      producao: [],
    }),
    operacao({
      viagem: '8310',
      navio: 'MAR DO SUL',
      nome_sce: 'MAR DO SUL',
      tipo: 'veiculo',
      produto: null,
      operador: 'CAR LOGISTICA',
      berco: 'PRMPS1',
      terminal: 'Praia Mole',
      ultima_requisicao: null,
      detalhe_lido_em: null,
      previsto: { unidades: 800, kg: 1200000 },
      realizado: { unidades: 700, kg: 1050000 },
      saldo: { unidades: 100, kg: 150000 },
      progresso_pct: 87.5,
      poroes: [],
      producao: [],
    }),
    operacao({
      viagem: '8320',
      navio: 'ARTEMIS',
      nome_sce: 'ARTEMIS',
      tipo: 'volume',
      produto: 'BOBINA OFF',
      situacao: 'aguardando',
      berco: '204',
      terminal: 'Capuaba',
      inicio: '2026-12-11',
      ultima_requisicao: null,
      previsto: { unidades: 300, kg: 600000 },
      realizado: { unidades: 0, kg: 0 },
      saldo: { unidades: 300, kg: 600000 },
      progresso_pct: 0,
      poroes: [{ porao: '1', porto_destino: null, carga: null, planejado_kg: 600000, conferido_kg: 0, saldo_kg: 600000 }],
      producao: [{ data: '2026-12-10', periodo: '01h', porao: '1', unidades: null, kg: null }],
    }),
    operacao({
      viagem: '8330',
      navio: 'NORDIC SEA',
      nome_sce: 'NORDIC SEA',
      tipo: 'volume',
      produto: 'TUBO',
      situacao: 'encerrada',
      encerrada: true,
      berco: '205',
      terminal: 'Vitória',
      previsto: { unidades: 0, kg: 0 },
      realizado: { unidades: 12, kg: 24000 },
      saldo: { unidades: 0, kg: 0 },
      progresso_pct: 0,
      poroes: [],
      producao: [],
    }),
  ];
}

export function criarAgora(): Registro {
  return {
    versao: 3,
    lido_em: LIDO_EM_ISO,
    verificado_em: VERIFICADO_ISO,
    fonte: 'ok',
    resumo: { em_operacao: 4, aguardando: 1, encerradas: 1 },
    operacoes: criarOperacoes(),
  };
}

export const RECEBIDO_FILA_ISO = '2026-12-10T20:30:20-03:00';

export function navioFila(campos: Registro): Registro {
  return {
    navio: 'NAVIO FILA',
    situacao: 'esperado',
    chegada_barra: null,
    eta: '2026-12-12T08:00:00-03:00',
    agencia: 'AGENCIA UM',
    operador: 'OPERADOR UM',
    terminal: 'Capuaba',
    berco: null,
    bandeira: 'Panamá',
    comprimento_m: 199,
    calado_chegada: '10,5',
    duv: '584402026',
    programacao: '2026058440',
    cargas: [{ operacao: 'embarque', mercadoria: 'BOBINAS', embalagem: 'PALETE', quantidade: 12000, unidade: 't' }],
    ...campos,
  };
}

export function criarNaviosFila(): Registro[] {
  return [
    navioFila({
      navio: 'MAR DO NORTE',
      situacao: 'na_barra',
      chegada_barra: '2026-12-10T08:45:00-03:00',
      eta: null,
      duv: '1001',
    }),
    navioFila({
      navio: 'ESTRELA DO SUL',
      situacao: 'na_barra',
      chegada_barra: '2026-12-09T20:45:00-03:00',
      eta: null,
      operador: 'OPERADOR DOIS',
      terminal: 'Praia Mole',
      duv: '1002',
      cargas: [{ operacao: 'desembarque', mercadoria: 'CARVAO', embalagem: null, quantidade: null, unidade: null }],
    }),
    navioFila({ navio: 'ONDA ALTA', eta: '2026-12-12T08:00:00-03:00', duv: '1003' }),
    navioFila({
      navio: 'VENTO LESTE',
      eta: '2026-12-20T08:00:00-03:00',
      operador: 'OPERADOR DOIS',
      terminal: 'Praia Mole',
      duv: '1004',
      cargas: [
        { operacao: 'embarque', mercadoria: 'CELULOSE', embalagem: null, quantidade: 3000, unidade: 't' },
        { operacao: 'desembarque', mercadoria: 'SOJA', embalagem: 'GRANEL', quantidade: 500, unidade: 't' },
      ],
    }),
    navioFila({ navio: 'MARE CHEIA', eta: '2027-01-19T08:00:00-03:00', duv: '1005' }),
    navioFila({ navio: 'CABO FRIO', eta: '2027-03-15T08:00:00-03:00', duv: '1006' }),
  ];
}

export function criarFila(): Registro {
  return {
    versao: 1,
    gerado_em: '2026-12-10T20:30:12-03:00',
    recebido_em: RECEBIDO_FILA_ISO,
    desatualizada: false,
    fontes: { barra: 'ok', esperados: 'ok', lineup: 'ok' },
    navios: criarNaviosFila(),
  };
}

export const CARGA_HTML = '<img src=x onerror=alert(1)>';
export const TEXTO_BIDI = 'NAVIO ‮abc‬ FIM';
export const TEXTO_LONGO = 'X'.repeat(300);

export function criarAgoraMalicioso(): Registro {
  const agora = criarAgora();
  const operacoes = agora['operacoes'] as Registro[];
  const primeira = operacoes[0] as Registro;
  primeira['navio'] = CARGA_HTML;
  primeira['produto'] = '<b>produto</b>';
  primeira['operador'] = '<script>alert(2)</script>';
  primeira['terminal'] = TEXTO_BIDI;
  primeira['poroes'] = [
    { porao: '1', porto_destino: CARGA_HTML, carga: TEXTO_LONGO.slice(0, 100), planejado_kg: 1000, conferido_kg: 500, saldo_kg: 500 },
  ];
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

export const SAUDE_AGORA_ISO = '2026-12-10T20:45:00-03:00';

export function criarExecucao(campos: Registro = {}): Registro {
  return {
    id: 'b3f1c2d4',
    inicio: '2026-12-10T20:44:00-03:00',
    ms: 4210,
    resultado: 'falhou',
    motivo: 'tempo_esgotado',
    etapa: 'ternos',
    status_http: null,
    requisicoes: 7,
    login: false,
    painel_mudou: true,
    cartoes: 14,
    viagens_detalhe: ['8299', '8296'],
    mudancas: 3,
    ...campos,
  };
}

export function criarSaude(): Registro {
  return {
    agora: SAUDE_AGORA_ISO,
    intervalo_coleta_s: 60,
    ultima_execucao: '2026-12-10T20:44:00-03:00',
    ultima_leitura_boa: '2026-12-10T20:40:12-03:00',
    falhas_seguidas: 1,
    login_bloqueado_ate: null,
    sessao_sce: true,
    contagem_24h: { ok: 1380, sem_mudanca: 0, falhou: 12, layout_mudou: 0, sem_credencial: 0, ignorada: 2 },
    motivos_24h: { sem_sessao: 4, tempo_esgotado: 8 },
    execucoes: [
      criarExecucao(),
      criarExecucao({ id: 'a1', inicio: '2026-12-10T20:43:00-03:00', resultado: 'ok', motivo: null, etapa: null, ms: 2500, mudancas: 0 }),
      criarExecucao({ id: 'a2', inicio: '2026-12-10T20:42:00-03:00', resultado: 'ignorada', motivo: null, etapa: null, ms: 0, requisicoes: 0, viagens_detalhe: [] }),
      criarExecucao({ id: 'a3', inicio: '2026-12-10T20:41:00-03:00', resultado: 'layout_mudou', motivo: 'layout_mudou', etapa: 'painel' }),
      criarExecucao({ id: 'a4', inicio: '2026-12-10T20:40:00-03:00', resultado: 'sem_credencial', motivo: 'sem_credencial', etapa: 'credencial' }),
      criarExecucao({ id: 'a5', inicio: '2026-12-10T20:39:00-03:00', resultado: 'sem_mudanca', motivo: null, etapa: null }),
    ],
  };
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
    'GET /api/fila': () => resposta(criarFila()),
    'GET /api/saude': () => (admin ? resposta(criarSaude()) : erroApi(403, 'proibido', 'Acesso restrito.')),
  };
}
