import { ErroDados } from './erros';
import {
  MAX_AGENDA,
  MAX_BERCOS,
  MAX_CARGAS,
  MAX_CHAVES,
  MAX_DIAS,
  MAX_HORAS,
  MAX_ITENS_INDICE,
  MAX_NAVIOS,
  MAX_VISITAS_MES,
} from './limites';
import type {
  Berco,
  Carga,
  CargaMovimentada,
  DadosAgora,
  DadosColeta,
  DiaIndicadores,
  EventoAgenda,
  FonteColeta,
  HoraBercos,
  IndiceDados,
  Movimentacao,
  Navio,
  Resumo,
  Situacao,
  StatusBerco,
  StatusFonte,
  TipoAgenda,
  UnidadeMovimentacao,
  Visita,
} from './tipos';

type Objeto = Record<string, unknown>;

const SITUACOES: readonly string[] = ['atracado', 'na_barra', 'esperado'];
const STATUS_BERCO: readonly string[] = ['disponivel', 'atracado', 'manutencao', 'indisponivel'];
const TIPOS_AGENDA: readonly string[] = ['atracacao', 'manutencao', 'indisponivel'];
const STATUS_FONTE: readonly string[] = ['ok', 'falhou', 'layout_mudou'];
const UNIDADES_MOVIMENTACAO: readonly string[] = ['t', 'un'];
const PADRAO_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const PADRAO_DIA = /^\d{4}-\d{2}-\d{2}$/;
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
  if (valor['versao'] !== 1) {
    const informada = typeof valor['versao'] === 'number' ? String(valor['versao']) : 'ausente';
    throw new ErroDados('versao', `Versão dos dados não suportada (${informada}); o painel entende a versão 1.`);
  }
  return valor;
}

function mapaNumerico(valor: unknown): Map<string, number> {
  const mapa = new Map<string, number>();
  if (!ehObjeto(valor)) {
    return mapa;
  }
  const entradas = Object.entries(valor);
  if (entradas.length > MAX_CHAVES) {
    throw new ErroDados('limite', 'Dados acima do limite aceito: mapa com chaves demais.');
  }
  for (const [chave, quantidade] of entradas) {
    const limpa = texto(chave, 100);
    const numeroValido = numero(quantidade);
    if (limpa !== null && numeroValido !== null) {
      mapa.set(limpa, numeroValido);
    }
  }
  return mapa;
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

function validarVisita(item: unknown): Visita | null {
  if (!ehObjeto(item)) {
    return null;
  }
  return {
    duv: texto(item['duv'], 40),
    navio: texto(item['navio']),
    agencia: texto(item['agencia']),
    operador: texto(item['operador']),
    terminal: texto(item['terminal'], 80),
    berco: texto(item['berco'], 40),
    cargas: validarCargas(item['cargas']),
    visto_primeiro_em: dataHora(item['visto_primeiro_em']),
    chegou_barra: dataHora(item['chegou_barra']),
    atracou: dataHora(item['atracou']),
    desatracou: dataHora(item['desatracou']),
    espera_barra_h: numero(item['espera_barra_h'], 0, 100000),
    tempo_atracado_h: numero(item['tempo_atracado_h'], 0, 100000),
  };
}

export function validarVisitas(bruto: unknown): Visita[] {
  const origem = raiz(bruto);
  return coletarValidos(lista(origem['visitas'], MAX_VISITAS_MES, 'visitas'), validarVisita);
}

function validarHora(item: unknown): HoraBercos | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const hora = dataHora(item['hora']);
  if (hora === null || !ehObjeto(item['bercos'])) {
    return null;
  }
  const entradas = Object.entries(item['bercos']);
  if (entradas.length > MAX_BERCOS) {
    throw new ErroDados('limite', 'Dados acima do limite aceito: berços por hora.');
  }
  const bercos = new Map<string, StatusBerco>();
  for (const [codigo, status] of entradas) {
    const limpo = texto(codigo, 40);
    if (limpo !== null && typeof status === 'string' && STATUS_BERCO.includes(status)) {
      bercos.set(limpo, status as StatusBerco);
    }
  }
  return { hora, bercos };
}

export function validarBercosMes(bruto: unknown): HoraBercos[] {
  const origem = raiz(bruto);
  return coletarValidos(lista(origem['horas'], MAX_HORAS, 'horas'), validarHora);
}

function validarDia(item: unknown): DiaIndicadores | null {
  if (!ehObjeto(item)) {
    return null;
  }
  const dia = item['dia'];
  if (typeof dia !== 'string' || !PADRAO_DIA.test(dia) || Number.isNaN(Date.parse(dia))) {
    return null;
  }
  return {
    dia,
    espera_media_barra_h: numero(item['espera_media_barra_h'], 0, 100000),
    ocupacao_bercos_pct: numero(item['ocupacao_bercos_pct'], 0, 100),
    atracacoes: numero(item['atracacoes'], 0, 100000),
    desatracacoes: numero(item['desatracacoes'], 0, 100000),
    na_barra_max: numero(item['na_barra_max'], 0, 100000),
    toneladas_por_mercadoria: mapaNumerico(item['toneladas_por_mercadoria']),
    toneladas_por_terminal: mapaNumerico(item['toneladas_por_terminal']),
    por_sentido: mapaNumerico(item['por_sentido']),
  };
}

export function validarDiario(bruto: unknown): DiaIndicadores[] {
  const origem = raiz(bruto);
  return coletarValidos(lista(origem['dias'], MAX_DIAS, 'dias'), validarDia);
}

export function validarColeta(bruto: unknown): DadosColeta {
  const origem = raiz(bruto);
  const fontes = new Map<string, FonteColeta>();
  if (ehObjeto(origem['fontes'])) {
    for (const [chave, valor] of Object.entries(origem['fontes']).slice(0, 50)) {
      const nome = texto(chave, 60);
      if (nome !== null && ehObjeto(valor)) {
        fontes.set(nome, {
          status: texto(valor['status'], 30),
          ultimo_ok: dataHora(valor['ultimo_ok']),
          falhas_seguidas: numero(valor['falhas_seguidas'], 0, 100000),
        });
      }
    }
  }
  return {
    ultima_coleta: dataHora(origem['ultima_coleta']),
    ultima_com_mudanca: dataHora(origem['ultima_com_mudanca']),
    fontes,
  };
}

export function validarIndice(bruto: unknown): IndiceDados {
  const origem = raiz(bruto);
  const meses = (valor: unknown, rotulo: string): string[] => {
    if (!Array.isArray(valor)) {
      return [];
    }
    return lista(valor, MAX_ITENS_INDICE, rotulo).filter(
      (item): item is string => typeof item === 'string' && PADRAO_MES.test(item),
    );
  };
  const anos = (valor: unknown): number[] => {
    if (!Array.isArray(valor)) {
      return [];
    }
    return lista(valor, MAX_ITENS_INDICE, 'diario').filter(
      (item): item is number => typeof item === 'number' && Number.isInteger(item) && item >= 2000 && item <= 2100,
    );
  };
  return {
    visitas: meses(origem['visitas'], 'visitas'),
    bercos: meses(origem['bercos'], 'bercos'),
    diario: anos(origem['diario']),
  };
}
