import { ErroDados } from './erros';
import { MAX_ACESSOS, MAX_OPERACOES, MAX_POROES, MAX_PRODUCAO } from './limites';
import type {
  Acesso,
  DadosAgora,
  Operacao,
  Porao,
  Producao,
  Quantidade,
  ResultadoAcesso,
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

function raiz(valor: unknown): Objeto {
  if (!ehObjeto(valor)) {
    throw new ErroDados('esquema', 'Dados fora do formato esperado.');
  }
  if (valor['versao'] !== VERSAO_SUPORTADA) {
    const informada = typeof valor['versao'] === 'number' ? String(valor['versao']) : 'ausente';
    throw new ErroDados(
      'versao',
      `Versão dos dados não suportada (${informada}); o painel entende a versão ${String(VERSAO_SUPORTADA)}.`,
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
  return {
    porao: textoOpcional(origem['porao'], 20, 'porão'),
    porto_destino: textoOpcional(origem['porto_destino'], 80, 'destino do porão'),
    carga: textoOpcional(origem['carga'], 120, 'carga do porão'),
    planejado_kg: numeroPositivo(origem['planejado_kg'], 'planejado_kg'),
    conferido_kg: numeroPositivo(origem['conferido_kg'], 'conferido_kg'),
    saldo_kg: numeroComSinal(origem['saldo_kg'], 'saldo_kg'),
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

export function validarAgora(bruto: unknown): DadosAgora {
  const origem = raiz(bruto);
  return {
    lido_em: dataHoraObrigatoria(origem['lido_em'], 'lido_em'),
    verificado_em: dataHoraOpcional(origem['verificado_em'], 'verificado_em'),
    fonte: enumerado(origem['fonte'], STATUS_FONTE, 'fonte'),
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
