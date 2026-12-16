import { ErroDados } from './erros';
import {
  MAX_ACESSOS,
  MAX_CARGAS_FILA,
  MAX_EXECUCOES,
  MAX_NAVIOS_FILA,
  MAX_OPERACOES,
  MAX_POROES,
  MAX_PRODUCAO,
  MAX_TEXTO_FILA,
  MAX_VIAGENS_DETALHE,
} from './limites';
import type {
  Acesso,
  CargaFila,
  DadosAgora,
  DadosFila,
  FonteFila,
  NavioFila,
  SentidoCarga,
  SituacaoFila,
  StatusFonteFila,
  EtapaColeta,
  Execucao,
  MotivoColeta,
  MotivoContado,
  Operacao,
  Porao,
  Producao,
  Quantidade,
  ResultadoAcesso,
  ResultadoExecucao,
  Saude,
  ResumoOperacoes,
  Sessao,
  SituacaoOperacao,
  StatusFonte,
  TipoOperacao,
} from './tipos';

type Objeto = Record<string, unknown>;

export const VERSAO_SUPORTADA = 3;

const SITUACOES: readonly SituacaoOperacao[] = ['em_operacao', 'aguardando', 'encerrada'];
const STATUS_FONTE: readonly StatusFonte[] = ['ok', 'falhou', 'layout_mudou', 'sem_credencial'];
export const MOTIVOS_COLETA: readonly MotivoColeta[] = [
  'sem_credencial',
  'credencial_invalida',
  'login_recusado',
  'login_em_espera',
  'sem_sessao',
  'http_status',
  'redirecionamento_recusado',
  'tempo_esgotado',
  'grande_demais',
  'vazio',
  'rede',
  'layout_mudou',
  'limite_requisicoes',
  'erro_interno',
];
export const RESULTADOS_EXECUCAO: readonly ResultadoExecucao[] = [
  'ok',
  'sem_mudanca',
  'falhou',
  'layout_mudou',
  'sem_credencial',
  'ignorada',
];
const ETAPAS_COLETA: readonly EtapaColeta[] = [
  'credencial',
  'login_formulario',
  'login_envio',
  'painel',
  'painel_encerrado',
  'viagem',
  'planejamento',
  'ternos',
  'armazenamento',
  'ciclo',
];
const TIPOS_OPERACAO: readonly TipoOperacao[] = ['volume', 'conteiner', 'veiculo'];
const RESULTADOS_ACESSO: readonly string[] = ['entrou', 'falhou', 'bloqueado', 'saiu'];
const PADRAO_DATA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const PADRAO_DATA = /^\d{4}-\d{2}-\d{2}$/;
const PADRAO_TURNO = /^\d{2}h$/;
const MAX_NUMERO = 1e12;
const MAX_PROGRESSO = 100000;

function ehObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function formato(rotulo: string): ErroDados {
  return new ErroDados('esquema', `Dados fora do formato esperado: ${rotulo}.`);
}

export function texto(valor: unknown, maximo = 200): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const aparado = valor.trim();
  return aparado === '' ? null : aparado.slice(0, maximo);
}

export function dataHora(valor: unknown): string | null {
  if (typeof valor !== 'string' || valor.length > 40 || !PADRAO_DATA_HORA.test(valor)) {
    return null;
  }
  return Number.isNaN(Date.parse(valor)) ? null : valor;
}

function textoObrigatorio(valor: unknown, maximo: number, rotulo: string): string {
  if (typeof valor !== 'string') {
    throw formato(rotulo);
  }
  const aparado = valor.trim();
  if (aparado === '') {
    throw formato(rotulo);
  }
  if (aparado.length > maximo) {
    throw new ErroDados('limite', `Dados acima do limite aceito: ${rotulo} é longo demais.`);
  }
  return aparado;
}

function textoOpcional(valor: unknown, maximo: number, rotulo: string): string | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor !== 'string') {
    throw formato(rotulo);
  }
  const aparado = valor.trim();
  if (aparado === '') {
    return null;
  }
  if (aparado.length > maximo) {
    throw new ErroDados('limite', `Dados acima do limite aceito: ${rotulo} é longo demais.`);
  }
  return aparado;
}

function numeroPositivo(valor: unknown, rotulo: string, maximo = MAX_NUMERO): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > maximo) {
    throw formato(rotulo);
  }
  return valor;
}

function numeroOpcional(valor: unknown, rotulo: string): number | null {
  return valor === null || valor === undefined ? null : numeroPositivo(valor, rotulo);
}

function numeroComSinal(valor: unknown, rotulo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || Math.abs(valor) > MAX_NUMERO) {
    throw formato(rotulo);
  }
  return valor;
}

function dataHoraObrigatoria(valor: unknown, rotulo: string): string {
  const lida = dataHora(valor);
  if (lida === null) {
    throw formato(rotulo);
  }
  return lida;
}

function dataHoraOpcional(valor: unknown, rotulo: string): string | null {
  return valor === null || valor === undefined ? null : dataHoraObrigatoria(valor, rotulo);
}

function lista(valor: unknown, maximo: number, rotulo: string): unknown[] {
  if (!Array.isArray(valor)) {
    throw formato(`${rotulo} ausente`);
  }
  if (valor.length > maximo) {
    throw new ErroDados('limite', `Dados acima do limite aceito: ${rotulo} tem itens demais.`);
  }
  return valor as unknown[];
}

function objeto(valor: unknown, rotulo: string): Objeto {
  if (!ehObjeto(valor)) {
    throw formato(rotulo);
  }
  return valor;
}

function raiz(valor: unknown, versaoEsperada = VERSAO_SUPORTADA): Objeto {
  if (!ehObjeto(valor)) {
    throw new ErroDados('esquema', 'Dados fora do formato esperado.');
  }
  if (valor['versao'] !== versaoEsperada) {
    const informada = typeof valor['versao'] === 'number' ? String(valor['versao']) : 'ausente';
    throw new ErroDados(
      'versao',
      `Versão dos dados não suportada (${informada}); o painel entende a versão ${String(versaoEsperada)}.`,
    );
  }
  return valor;
}

function enumerado<T extends string>(valor: unknown, permitidos: readonly T[], rotulo: string): T {
  const achado = permitidos.find((permitido) => permitido === valor);
  if (achado === undefined) {
    throw formato(rotulo);
  }
  return achado;
}

function quantidade(valor: unknown, rotulo: string, comSinal: boolean): Quantidade {
  const origem = objeto(valor, rotulo);
  const ler = comSinal ? numeroComSinal : numeroPositivo;
  return { unidades: ler(origem['unidades'], `${rotulo}.unidades`), kg: ler(origem['kg'], `${rotulo}.kg`) };
}

function validarPorao(item: unknown): Porao {
  const origem = objeto(item, 'porão');
  const planejado = numeroPositivo(origem['planejado_kg'], 'planejado_kg');
  const conferido = numeroPositivo(origem['conferido_kg'], 'conferido_kg');
  const saldo = origem['saldo_kg'];
  return {
    porao: textoOpcional(origem['porao'], 20, 'porão'),
    porto_destino: textoOpcional(origem['porto_destino'], 80, 'destino do porão'),
    carga: textoOpcional(origem['carga'], 120, 'carga do porão'),
    planejado_kg: planejado,
    conferido_kg: conferido,
    saldo_kg: saldo === null || saldo === undefined ? planejado - conferido : numeroComSinal(saldo, 'saldo_kg'),
  };
}

function validarProducao(item: unknown): Producao {
  const origem = objeto(item, 'produção');
  const data = textoObrigatorio(origem['data'], 10, 'data da produção');
  const periodo = textoObrigatorio(origem['periodo'], 10, 'turno da produção');
  if (!PADRAO_DATA.test(data) || !PADRAO_TURNO.test(periodo)) {
    throw formato('produção');
  }
  return {
    data,
    periodo,
    porao: textoOpcional(origem['porao'], 20, 'porão da produção'),
    unidades: numeroOpcional(origem['unidades'], 'unidades da produção'),
    kg: numeroOpcional(origem['kg'], 'kg da produção'),
  };
}

function validarOperacao(item: unknown): Operacao {
  const origem = objeto(item, 'operação');
  const situacao = enumerado(origem['situacao'], SITUACOES, 'situação');
  return {
    viagem: textoObrigatorio(origem['viagem'], 40, 'viagem'),
    navio: textoObrigatorio(origem['navio'], 120, 'navio'),
    nome_sce: textoOpcional(origem['nome_sce'], 200, 'nome no SCE'),
    tipo: enumerado(origem['tipo'], TIPOS_OPERACAO, 'tipo'),
    produto: textoOpcional(origem['produto'], 120, 'produto'),
    operador: textoOpcional(origem['operador'], 120, 'operador'),
    berco: textoOpcional(origem['berco'], 40, 'berço'),
    terminal: textoOpcional(origem['terminal'], 80, 'terminal'),
    inicio: textoOpcional(origem['inicio'], 10, 'início'),
    situacao,
    encerrada: origem['encerrada'] === true,
    detalhe_lido_em: dataHoraOpcional(origem['detalhe_lido_em'], 'detalhe_lido_em'),
    ultima_requisicao: textoOpcional(origem['ultima_requisicao'], 60, 'última requisição'),
    previsto: quantidade(origem['previsto'], 'previsto', false),
    realizado: quantidade(origem['realizado'], 'realizado', false),
    saldo: quantidade(origem['saldo'], 'saldo', true),
    progresso_pct: numeroPositivo(origem['progresso_pct'], 'progresso_pct', MAX_PROGRESSO),
    poroes: lista(origem['poroes'], MAX_POROES, 'porões').map(validarPorao),
    producao: lista(origem['producao'], MAX_PRODUCAO, 'produção').map(validarProducao),
  };
}

function validarResumo(valor: unknown): ResumoOperacoes {
  const origem = objeto(valor, 'resumo');
  return {
    em_operacao: numeroPositivo(origem['em_operacao'], 'resumo.em_operacao', 100000),
    aguardando: numeroPositivo(origem['aguardando'], 'resumo.aguardando', 100000),
    encerradas: numeroPositivo(origem['encerradas'], 'resumo.encerradas', 100000),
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

export function motivoDaApi(valor: unknown): MotivoColeta | null {
  return typeof valor === 'string' ? (MOTIVOS_COLETA.find((motivo) => motivo === valor) ?? 'erro_interno') : null;
}

export function falhasDaApi(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 && valor <= MAX_NUMERO ? valor : null;
}

function motivoOpcional(valor: unknown, rotulo: string): MotivoColeta | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor !== 'string') {
    throw formato(rotulo);
  }
  return MOTIVOS_COLETA.find((motivo) => motivo === valor) ?? 'erro_interno';
}

export function validarAgora(bruto: unknown): DadosAgora {
  const origem = raiz(bruto);
  return {
    lido_em: dataHoraObrigatoria(origem['lido_em'], 'lido_em'),
    verificado_em: dataHoraOpcional(origem['verificado_em'], 'verificado_em'),
    fonte: enumerado(origem['fonte'], STATUS_FONTE, 'fonte'),
    motivo: motivoOpcional(origem['motivo'], 'motivo'),
    falhas_seguidas: numeroOpcional(origem['falhas_seguidas'], 'falhas_seguidas'),
    intervalo_coleta_s: numeroOpcional(origem['intervalo_coleta_s'], 'intervalo_coleta_s'),
    resumo: validarResumo(origem['resumo']),
    operacoes: lista(origem['operacoes'], MAX_OPERACOES, 'operações').map(validarOperacao),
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

function etapaOpcional(valor: unknown): EtapaColeta | null {
  if (valor === null || valor === undefined) {
    return null;
  }
  if (typeof valor !== 'string') {
    throw formato('etapa da execução');
  }
  return ETAPAS_COLETA.find((permitida) => permitida === valor) ?? null;
}

function validarExecucao(item: unknown): Execucao {
  const origem = objeto(item, 'execução');
  const viagens = origem['viagens_detalhe'];
  if (viagens !== undefined && !Array.isArray(viagens)) {
    throw formato('viagens_detalhe');
  }
  const listaViagens = (viagens ?? []) as unknown[];
  if (listaViagens.length > MAX_VIAGENS_DETALHE) {
    throw new ErroDados('limite', 'Dados acima do limite aceito: viagens_detalhe tem itens demais.');
  }
  return {
    id: textoObrigatorio(origem['id'], 64, 'id da execução'),
    inicio: dataHoraObrigatoria(origem['inicio'], 'início da execução'),
    ms: numeroPositivo(origem['ms'], 'ms'),
    resultado: enumerado(origem['resultado'], RESULTADOS_EXECUCAO, 'resultado da execução'),
    motivo: motivoOpcional(origem['motivo'], 'motivo da execução'),
    etapa: etapaOpcional(origem['etapa']),
    status_http: numeroOpcional(origem['status_http'], 'status_http'),
    requisicoes: numeroPositivo(origem['requisicoes'], 'requisicoes'),
    login: origem['login'] === true,
    painel_mudou: origem['painel_mudou'] === true,
    cartoes: numeroOpcional(origem['cartoes'], 'cartoes'),
    viagens_lidas: listaViagens.length,
    mudancas: numeroPositivo(origem['mudancas'], 'mudancas'),
  };
}

function booleano(valor: unknown, rotulo: string): boolean {
  if (typeof valor !== 'boolean') {
    throw formato(rotulo);
  }
  return valor;
}

function validarContagem(valor: unknown): Record<ResultadoExecucao, number> {
  const origem = objeto(valor, 'contagem_24h');
  const contagem = {} as Record<ResultadoExecucao, number>;
  for (const resultado of RESULTADOS_EXECUCAO) {
    const lido = origem[resultado];
    contagem[resultado] = lido === undefined ? 0 : numeroPositivo(lido, `contagem_24h.${resultado}`);
  }
  return contagem;
}

function validarMotivos(valor: unknown): MotivoContado[] {
  const origem = objeto(valor, 'motivos_24h');
  const totais = new Map<MotivoColeta, number>();
  for (const [chave, lido] of Object.entries(origem)) {
    const motivo = MOTIVOS_COLETA.find((permitido) => permitido === chave) ?? 'erro_interno';
    totais.set(motivo, (totais.get(motivo) ?? 0) + numeroPositivo(lido, `motivos_24h.${motivo}`));
  }
  return [...totais.entries()].map(([motivo, total]): MotivoContado => ({ motivo, total }));
}

function validarExecucaoOuNulo(item: unknown): Execucao | null {
  try {
    return validarExecucao(item);
  } catch (erro) {
    if (erro instanceof ErroDados) {
      return null;
    }
    throw erro;
  }
}

export function validarSaude(bruto: unknown): Saude {
  const origem = objeto(bruto, 'saúde da coleta');
  const execucoesBrutas = lista(origem['execucoes'], MAX_EXECUCOES, 'execuções');
  const execucoes = coletarValidos(execucoesBrutas, validarExecucaoOuNulo);
  return {
    agora: dataHoraObrigatoria(origem['agora'], 'agora'),
    intervalo_coleta_s: numeroPositivo(origem['intervalo_coleta_s'], 'intervalo_coleta_s'),
    ultima_execucao: dataHoraOpcional(origem['ultima_execucao'], 'ultima_execucao'),
    ultima_leitura_boa: dataHoraOpcional(origem['ultima_leitura_boa'], 'ultima_leitura_boa'),
    falhas_seguidas: numeroPositivo(origem['falhas_seguidas'], 'falhas_seguidas'),
    login_bloqueado_ate: dataHoraOpcional(origem['login_bloqueado_ate'], 'login_bloqueado_ate'),
    sessao_sce: booleano(origem['sessao_sce'], 'sessao_sce'),
    contagem_24h: validarContagem(origem['contagem_24h']),
    motivos_24h: validarMotivos(origem['motivos_24h']),
    execucoes,
    execucoes_ocultas: execucoesBrutas.length - execucoes.length,
  };
}

const SITUACOES_FILA: readonly SituacaoFila[] = ['na_barra', 'esperado'];
const SENTIDOS_CARGA: readonly SentidoCarga[] = ['embarque', 'desembarque'];
const STATUS_FONTE_FILA: readonly StatusFonteFila[] = ['ok', 'falhou'];
const FONTES_FILA: readonly FonteFila[] = ['barra', 'esperados', 'lineup'];
const VERSAO_FILA = 1;
const PADRAO_DATA_HORA_FILA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const CONTROLES_DIRECAO = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

function dataHoraFilaObrigatoria(valor: unknown, rotulo: string): string {
  if (typeof valor !== 'string' || !PADRAO_DATA_HORA_FILA.test(valor)) {
    throw formato(rotulo);
  }
  return dataHoraObrigatoria(valor, rotulo);
}

function dataHoraFilaOpcional(valor: unknown, rotulo: string): string | null {
  return valor === null || valor === undefined ? null : dataHoraFilaObrigatoria(valor, rotulo);
}

function textoFilaObrigatorio(valor: unknown, rotulo: string): string {
  const lido = textoObrigatorio(valor, MAX_TEXTO_FILA, rotulo);
  if (CONTROLES_DIRECAO.test(lido)) {
    throw formato(rotulo);
  }
  return lido;
}

function textoFilaOpcional(valor: unknown, rotulo: string): string | null {
  const lido = textoOpcional(valor, MAX_TEXTO_FILA, rotulo);
  if (lido !== null && CONTROLES_DIRECAO.test(lido)) {
    throw formato(rotulo);
  }
  return lido;
}

function sentidoOpcional(valor: unknown): SentidoCarga | null {
  return valor === null || valor === undefined ? null : enumerado(valor, SENTIDOS_CARGA, 'sentido da carga');
}

function validarCargaFila(item: unknown): CargaFila {
  const origem = objeto(item, 'carga');
  return {
    operacao: sentidoOpcional(origem['operacao']),
    mercadoria: textoFilaOpcional(origem['mercadoria'], 'mercadoria'),
    embalagem: textoFilaOpcional(origem['embalagem'], 'embalagem'),
    quantidade: numeroOpcional(origem['quantidade'], 'quantidade da carga'),
    unidade: textoFilaOpcional(origem['unidade'], 'unidade da carga'),
  };
}

function validarNavioFila(item: unknown): NavioFila {
  const origem = objeto(item, 'navio da fila');
  return {
    navio: textoFilaObrigatorio(origem['navio'], 'navio'),
    situacao: enumerado(origem['situacao'], SITUACOES_FILA, 'situação do navio'),
    chegada_barra: dataHoraFilaOpcional(origem['chegada_barra'], 'chegada_barra'),
    eta: dataHoraFilaOpcional(origem['eta'], 'eta'),
    agencia: textoFilaOpcional(origem['agencia'], 'agência'),
    operador: textoFilaOpcional(origem['operador'], 'operador'),
    terminal: textoFilaOpcional(origem['terminal'], 'terminal'),
    berco: textoFilaOpcional(origem['berco'], 'berço'),
    bandeira: textoFilaOpcional(origem['bandeira'], 'bandeira'),
    comprimento_m: numeroOpcional(origem['comprimento_m'], 'comprimento_m'),
    calado_chegada: textoFilaOpcional(origem['calado_chegada'], 'calado de chegada'),
    duv: textoFilaOpcional(origem['duv'], 'DUV'),
    programacao: textoFilaOpcional(origem['programacao'], 'programação'),
    cargas: lista(origem['cargas'], MAX_CARGAS_FILA, 'cargas').map(validarCargaFila),
  };
}

function validarNavioFilaOuNulo(item: unknown): NavioFila | null {
  try {
    return validarNavioFila(item);
  } catch (erro) {
    if (erro instanceof ErroDados) {
      return null;
    }
    throw erro;
  }
}

function validarFontesFila(valor: unknown): Record<FonteFila, StatusFonteFila> {
  const origem = objeto(valor, 'fontes');
  const fontes = {} as Record<FonteFila, StatusFonteFila>;
  for (const fonte of FONTES_FILA) {
    fontes[fonte] = enumerado(origem[fonte], STATUS_FONTE_FILA, `fontes.${fonte}`);
  }
  return fontes;
}

export function validarFila(bruto: unknown): DadosFila {
  const origem = raiz(bruto, VERSAO_FILA);
  const brutos = lista(origem['navios'], MAX_NAVIOS_FILA, 'navios');
  const navios = coletarValidos(brutos, validarNavioFilaOuNulo);
  return {
    gerado_em: dataHoraFilaObrigatoria(origem['gerado_em'], 'gerado_em'),
    recebido_em: dataHoraFilaObrigatoria(origem['recebido_em'], 'recebido_em'),
    desatualizada: booleano(origem['desatualizada'], 'desatualizada'),
    fontes: validarFontesFila(origem['fontes']),
    navios,
    navios_ocultos: brutos.length - navios.length,
  };
}
