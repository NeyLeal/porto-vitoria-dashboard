import { ErroDados } from './erros';
import {
  MAX_ACESSOS,
  MAX_AGENDA,
  MAX_BERCOS,
  MAX_CARGAS,
  MAX_CONFERENCIAS,
  MAX_NAVIOS,
  MAX_POROES,
  MAX_PRODUCAO,
} from './limites';
import type {
  Acesso,
  Berco,
  Carga,
  CargaMovimentada,
  Conferencia,
  DadosAgora,
  EventoAgenda,
  Movimentacao,
  Navio,
  PoraoConferencia,
  ProducaoConferencia,
  QuantidadeConferencia,
  Resumo,
  ResultadoAcesso,
  Sessao,
  Situacao,
  StatusBerco,
  StatusFonte,
  TipoAgenda,
  TipoConferencia,
  UnidadeMovimentacao,
} from './tipos';

type Objeto = Record<string, unknown>;

const SITUACOES: readonly string[] = ['atracado', 'na_barra', 'esperado'];
const STATUS_BERCO: readonly string[] = ['disponivel', 'atracado', 'manutencao', 'indisponivel'];
const TIPOS_AGENDA: readonly string[] = ['atracacao', 'manutencao', 'indisponivel'];
const STATUS_FONTE: readonly string[] = ['ok', 'falhou', 'layout_mudou', 'sem_credencial'];
const TIPOS_CONFERENCIA: readonly string[] = ['volume', 'conteiner', 'veiculo'];
const RESULTADOS_ACESSO: readonly string[] = ['entrou', 'falhou', 'bloqueado', 'saiu'];
const UNIDADES_MOVIMENTACAO: readonly string[] = ['t', 'un'];
const PADRAO_DATA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const MAX_NUMERO = 1e12;

function ehObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

export function texto(valor: unknown, maximo = 200): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const aparado = valor.trim();
  return aparado === '' ? null : aparado.slice(0, maximo);
}

export function numero(valor: unknown, minimo = 0, maximo = MAX_NUMERO): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= minimo && valor <= maximo
    ? valor
    : null;
}

export function dataHora(valor: unknown): string | null {
  if (typeof valor !== 'string' || valor.length > 40 || !PADRAO_DATA_HORA.test(valor)) {
    return null;
  }
  return Number.isNaN(Date.parse(valor)) ? null : valor;
}

function porcentagem(valor: unknown): number | null {
  if (typeof valor !== 'number' || Number.isNaN(valor)) {
    return null;
  }
  return Math.min(100, Math.max(0, valor));
}

function lista(valor: unknown, maximo: number, rotulo: string): unknown[] {
  if (!Array.isArray(valor)) {
    throw new ErroDados('esquema', `Dados fora do formato esperado: ${rotulo} ausente.`);
  }
  if (valor.length > maximo) {
    throw new ErroDados('limite', `Dados acima do limite aceito: ${rotulo} tem itens demais.`);
  }
  return valor as unknown[];
}

function raiz(valor: unknown): Objeto {
  if (!ehObjeto(valor)) {
    throw new ErroDados('esquema', 'Dados fora do formato esperado.');
  }
  if (valor['versao'] !== 2) {
    const informada = typeof valor['versao'] === 'number' ? String(valor['versao']) : 'ausente';
    throw new ErroDados('versao', `Versão dos dados não suportada (${informada}); o painel entende a versão 2.`);
  }
  return valor;
}

function validarCargas(valor: unknown): Carga[] {
  if (!Array.isArray(valor)) {
    return [];
  }
  const cargas: Carga[] = [];
  for (const item of (valor as unknown[]).slice(0, MAX_CARGAS)) {
    if (!ehObjeto(item)) {
      continue;
    }
    cargas.push({
      operacao: texto(item['operacao'], 40),
      mercadoria: texto(item['mercadoria']),
      quantidade: numero(item['quantidade']),
      unidade: texto(item['unidade'], 20),
      embalagem: texto(item['embalagem'], 60),
    });
  }
  return cargas;
}

function validarCargaMovimentada(item: unknown): CargaMovimentada | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const mercadoria = texto(item['mercadoria']);
  const total = numero(item['total']);
  const movimentado = numero(item['movimentado']);
  const restante = numero(item['restante']);
  if (mercadoria === null || total === null || movimentado === null || restante === null) {
    return null;
  }
  return {
    mercadoria,
    operador: texto(item['operador']),
    total,
    movimentado,
    restante,
    progresso_pct: numero(item['progresso_pct'], 0, 100),
  };
}

function validarMovimentacao(valor: unknown): Movimentacao | null {
  if (!ehObjeto(valor)) {
    return null;
  }
  const total = numero(valor['total']);
  const movimentado = numero(valor['movimentado']);
  const restante = numero(valor['restante']);
  if (total === null || movimentado === null || restante === null) {
    return null;
  }
  const unidade = valor['unidade'];
  const cargas: CargaMovimentada[] = [];
  if (Array.isArray(valor['cargas'])) {
    for (const item of (valor['cargas'] as unknown[]).slice(0, MAX_CARGAS)) {
      const carga = validarCargaMovimentada(item);
      if (carga !== null) {
        cargas.push(carga);
      }
    }
  }
  return {
    unidade: typeof unidade === 'string' && UNIDADES_MOVIMENTACAO.includes(unidade) ? (unidade as UnidadeMovimentacao) : null,
    total,
    movimentado,
    restante,
    progresso_pct: numero(valor['progresso_pct'], 0, 100),
    cargas,
  };
}

function quantidadeConferencia(valor: unknown): QuantidadeConferencia {
  const origem = ehObjeto(valor) ? valor : {};
  return { unidades: numero(origem['unidades']), kg: numero(origem['kg']) };
}

function validarPorao(item: unknown): PoraoConferencia | null {
  if (!ehObjeto(item)) {
    return null;
  }
  return {
    porao: texto(item['porao'], 20),
    porto_destino: texto(item['porto_destino'], 80),
    carga: texto(item['carga'], 120),
    planejado_kg: numero(item['planejado_kg']),
    conferido_kg: numero(item['conferido_kg']),
    saldo_kg: numero(item['saldo_kg'], -MAX_NUMERO),
  };
}

function validarProducao(item: unknown): ProducaoConferencia | null {
  if (!ehObjeto(item)) {
    return null;
  }
  return {
    data: texto(item['data'], 10),
    periodo: texto(item['periodo'], 10),
    porao: texto(item['porao'], 20),
    unidades: numero(item['unidades']),
    kg: numero(item['kg']),
  };
}

function validarConferencia(item: unknown): Conferencia | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const tipo = item['tipo'];
  if (typeof tipo !== 'string' || !TIPOS_CONFERENCIA.includes(tipo)) {
    return null;
  }
  const saldo = ehObjeto(item['saldo']) ? item['saldo'] : {};
  return {
    viagem: texto(item['viagem'], 40),
    tipo: tipo as TipoConferencia,
    encerrada: item['encerrada'] === true,
    lido_em: dataHora(item['lido_em']),
    ultima_requisicao: texto(item['ultima_requisicao'], 60),
    previsto: quantidadeConferencia(item['previsto']),
    realizado: quantidadeConferencia(item['realizado']),
    saldo: {
      unidades: numero(saldo['unidades'], -MAX_NUMERO),
      kg: numero(saldo['kg'], -MAX_NUMERO),
    },
    progresso_pct: numero(item['progresso_pct'], 0, 100),
    poroes: Array.isArray(item['poroes'])
      ? coletarValidos((item['poroes'] as unknown[]).slice(0, MAX_POROES), validarPorao)
      : [],
    producao: Array.isArray(item['producao'])
      ? coletarValidos((item['producao'] as unknown[]).slice(0, MAX_PRODUCAO), validarProducao)
      : [],
  };
}

function validarConferencias(valor: unknown): Conferencia[] {
  if (!Array.isArray(valor)) {
    return [];
  }
  return coletarValidos((valor as unknown[]).slice(0, MAX_CONFERENCIAS), validarConferencia);
}

function validarNavio(item: unknown): Navio | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const situacao = item['situacao'];
  if (typeof situacao !== 'string' || !SITUACOES.includes(situacao)) {
    return null;
  }
  return {
    duv: texto(item['duv'], 40),
    situacao: situacao as Situacao,
    atracacao: texto(item['atracacao'], 40),
    navio: texto(item['navio']),
    bandeira: texto(item['bandeira'], 60),
    comprimento_m: numero(item['comprimento_m'], 0, 1000),
    agencia: texto(item['agencia']),
    operador: texto(item['operador']),
    cais: texto(item['cais'], 80),
    berco: texto(item['berco'], 40),
    terminal: texto(item['terminal'], 80),
    eta: dataHora(item['eta']),
    chegada_barra: dataHora(item['chegada_barra']),
    atracou_em: dataHora(item['atracou_em']),
    saida_prevista: dataHora(item['saida_prevista']),
    progresso_pct: porcentagem(item['progresso_pct']),
    movimentacao: validarMovimentacao(item['movimentacao']),
    cargas: validarCargas(item['cargas']),
    conferencias: validarConferencias(item['conferencias']),
  };
}

function validarBerco(item: unknown): Berco | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const codigo = texto(item['codigo'], 40);
  const status = item['status'];
  if (codigo === null || typeof status !== 'string' || !STATUS_BERCO.includes(status)) {
    return null;
  }
  return {
    codigo,
    nome: texto(item['nome']),
    terminal: texto(item['terminal'], 80),
    status: status as StatusBerco,
    navio: texto(item['navio']),
    inicio: dataHora(item['inicio']),
    fim: dataHora(item['fim']),
    motivo: texto(item['motivo'], 300),
    observacao: texto(item['observacao'], 300),
  };
}

function validarEvento(item: unknown): EventoAgenda | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const berco = texto(item['berco'], 40);
  const inicio = dataHora(item['inicio']);
  const fim = dataHora(item['fim']);
  const tipo = item['tipo'];
  if (
    berco === null ||
    inicio === null ||
    fim === null ||
    typeof tipo !== 'string' ||
    !TIPOS_AGENDA.includes(tipo) ||
    Date.parse(fim) <= Date.parse(inicio)
  ) {
    return null;
  }
  return { berco, inicio, fim, tipo: tipo as TipoAgenda, descricao: texto(item['descricao']) };
}

function validarResumo(valor: unknown): Resumo {
  const origem = ehObjeto(valor) ? valor : {};
  const contagem = (chave: string): number => numero(origem[chave], 0, 100000) ?? 0;
  return {
    atracados: contagem('atracados'),
    na_barra: contagem('na_barra'),
    esperados: contagem('esperados'),
    bercos_disponiveis: contagem('bercos_disponiveis'),
    bercos_manutencao: contagem('bercos_manutencao'),
    bercos_indisponiveis: contagem('bercos_indisponiveis'),
  };
}

function coletarValidos<T>(itens: unknown[], validar: (item: unknown) => T | null): T[] {
  const validos: T[] = [];
  for (const item of itens) {
    const resultado = validar(item);
    if (resultado !== null) {
      validos.push(resultado);
    }
  }
  return validos;
}

export function validarAgora(bruto: unknown): DadosAgora {
  const origem = raiz(bruto);
  const navios = coletarValidos(lista(origem['navios'], MAX_NAVIOS, 'navios'), validarNavio);
  const bercos = coletarValidos(lista(origem['bercos'], MAX_BERCOS, 'berços'), validarBerco);
  const agenda = coletarValidos(
    Array.isArray(origem['agenda_bercos']) ? lista(origem['agenda_bercos'], MAX_AGENDA, 'agenda') : [],
    validarEvento,
  );
  if (!ehObjeto(origem['resumo'])) {
    throw new ErroDados('esquema', 'Dados fora do formato esperado: resumo ausente.');
  }
  const fontes = new Map<string, StatusFonte>();
  if (ehObjeto(origem['fontes'])) {
    for (const [chave, valor] of Object.entries(origem['fontes']).slice(0, 50)) {
      const nome = texto(chave, 60);
      if (nome !== null && typeof valor === 'string' && STATUS_FONTE.includes(valor)) {
        fontes.set(nome, valor as StatusFonte);
      } else if (nome !== null) {
        fontes.set(nome, 'falhou');
      }
    }
  }
  return {
    verificado_em: dataHora(origem['verificado_em']),
    coletado_em: dataHora(origem['coletado_em']),
    fonte_atualizada_em: dataHora(origem['fonte_atualizada_em']),
    resumo: validarResumo(origem['resumo']),
    navios,
    bercos,
    agenda_bercos: agenda,
    fontes,
  };
}

function validarAcesso(item: unknown): Acesso | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const resultado = item['resultado'];
  return {
    em: dataHora(item['em']),
    usuario: texto(item['usuario'], 64),
    resultado:
      typeof resultado === 'string' && RESULTADOS_ACESSO.includes(resultado) ? (resultado as ResultadoAcesso) : null,
    ip: texto(item['ip'], 45),
    navegador: texto(item['navegador'], 256),
  };
}

export function validarAcessos(bruto: unknown): Acesso[] {
  if (!ehObjeto(bruto)) {
    throw new ErroDados('esquema', 'Dados fora do formato esperado.');
  }
  return coletarValidos(lista(bruto['acessos'], MAX_ACESSOS, 'acessos'), validarAcesso);
}

export function validarSessao(bruto: unknown): Sessao {
  if (!ehObjeto(bruto)) {
    throw new ErroDados('esquema', 'Sessão fora do formato esperado.');
  }
  const usuario = bruto['usuario'];
  const admin = bruto['admin'];
  const expiraEm = bruto['expira_em'];
  if (
    typeof usuario !== 'string' ||
    usuario.length < 1 ||
    usuario.length > 64 ||
    typeof admin !== 'boolean' ||
    typeof expiraEm !== 'string'
  ) {
    throw new ErroDados('esquema', 'Sessão fora do formato esperado.');
  }
  return { usuario, admin, expira_em: expiraEm };
}
