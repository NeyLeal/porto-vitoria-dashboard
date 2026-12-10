import { progressoDoNavio } from "./parserLineup.ts";
import { chaveNome, normalizarEmpresa } from "./texto.ts";
import { emMilissegundos } from "./tempo.ts";
import type {
  Berco,
  Carga,
  CargaLineup,
  DadosFontes,
  EventoAgenda,
  NavioLineup,
  NavioPcn,
  PaginaPcn,
  StatusPorFonte,
} from "./tipos.ts";

export const LIMITE_DIAS_NA_BARRA = 60;

const DIA_MS = 86400000;
const PROGRAMACAO = /^\d{10}$/;
const DUV = /^(\d+)(\d{4})$/;
const FONTES_PCN = [
  ["atracados", "atracado"],
  ["barra", "na_barra"],
  ["esperados", "esperado"],
] as const;
const ORDEM_SITUACAO = new Map([
  ["atracado", 0],
  ["na_barra", 1],
  ["esperado", 2],
]);

export interface CargaMovimentacao {
  mercadoria: string | null;
  operador: string | null;
  total: number | null;
  movimentado: number | null;
  restante: number | null;
  progresso_pct: number | null;
}

export interface Movimentacao {
  unidade: string | null;
  total: number;
  movimentado: number;
  restante: number;
  progresso_pct: number;
  cargas: CargaMovimentacao[];
}

export interface NavioAgora {
  duv: string | null;
  situacao: string;
  atracacao: string | null;
  programacao: string | null;
  navio: string | null;
  bandeira: string | null;
  comprimento_m: number | null;
  calado_chegada: string | null;
  calado_saida: string | null;
  agencia: string | null;
  operador: string | null;
  cais: string | null;
  berco: string | null;
  terminal: string;
  eta: string | null;
  chegada_barra: string | null;
  atracou_em: string | null;
  saida_prevista: string | null;
  progresso_pct: number | null;
  movimentacao: Movimentacao | null;
  cargas: Carga[];
  conferencias: never[];
}

function comparar(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

export function programacaoDaDuv(duv: string | null): string | null {
  if (duv === null) {
    return null;
  }
  const encontrado = DUV.exec(duv);
  const prefixo = encontrado?.[1];
  const sufixo = encontrado?.[2];
  if (prefixo === undefined || sufixo === undefined) {
    return null;
  }
  return `${sufixo}${String(Number(prefixo)).padStart(6, "0")}`;
}

function programacaoDoNavio(pcn: NavioPcn, situacao: string): string | null {
  if (situacao === "atracado") {
    return programacaoDaDuv(pcn.duv);
  }
  const numeroProgramacao = (pcn.identificador ?? "").split("/")[0] ?? "";
  return PROGRAMACAO.test(numeroProgramacao) ? numeroProgramacao : null;
}

export function navioDePcn(pcn: NavioPcn, situacao: string): NavioAgora {
  const programacao = programacaoDoNavio(pcn, situacao);
  const atracado = situacao === "atracado";
  return {
    duv: pcn.duv ?? programacao ?? pcn.identificador,
    situacao,
    atracacao: atracado ? pcn.identificador : null,
    programacao,
    navio: pcn.navio,
    bandeira: pcn.bandeira,
    comprimento_m: pcn.comprimentoM,
    calado_chegada: pcn.caladoChegada,
    calado_saida: pcn.caladoSaida,
    agencia: pcn.agencia,
    operador: pcn.operador,
    cais: pcn.cais,
    berco: atracado ? pcn.berco : null,
    terminal: pcn.terminal,
    eta: situacao === "esperado" ? pcn.data1 : null,
    chegada_barra: situacao === "na_barra" ? pcn.data1 : null,
    atracou_em: atracado ? pcn.data1 : null,
    saida_prevista: atracado ? pcn.data2 : null,
    progresso_pct: null,
    movimentacao: null,
    cargas: pcn.cargas,
    conferencias: [],
  };
}

function recenteNaBarra(pcn: NavioPcn, agora: Date): boolean {
  if (pcn.data1 === null) {
    return true;
  }
  return emMilissegundos(pcn.data1) >= agora.getTime() - LIMITE_DIAS_NA_BARRA * DIA_MS;
}

function arredondarPar(valor: number): number {
  const piso = Math.floor(valor);
  const diferenca = valor - piso;
  if (diferenca < 0.5) {
    return piso;
  }
  if (diferenca > 0.5) {
    return piso + 1;
  }
  return piso % 2 === 0 ? piso : piso + 1;
}

function movimentacaoDaCarga(carga: CargaLineup): CargaMovimentacao {
  const { quantidade, progressoPct } = carga;
  const total = quantidade !== null && quantidade > 0 ? quantidade : null;
  const limitado = progressoPct === null ? null : Math.min(progressoPct, 100);
  let movimentado: number | null = null;
  let restante: number | null = null;
  if (total !== null && limitado !== null) {
    movimentado = arredondarPar((total * limitado) / 100);
    restante = Math.max(total - movimentado, 0);
  }
  return {
    mercadoria: carga.mercadoria,
    operador: normalizarEmpresa(carga.operador),
    total,
    movimentado,
    restante,
    progresso_pct: limitado,
  };
}

function unidadeDasCargas(cargas: Carga[]): string | null {
  const unidades = new Set(
    cargas.filter((carga) => carga.quantidade !== null).map((carga) => carga.unidade),
  );
  if (unidades.size !== 1) {
    return null;
  }
  return [...unidades][0] ?? null;
}

export function montarMovimentacao(linha: NavioLineup, cargasPcn: Carga[]): Movimentacao | null {
  const cargas = linha.cargas.map(movimentacaoDaCarga);
  const validas = cargas.filter(
    (carga): carga is CargaMovimentacao & { total: number; movimentado: number; restante: number } =>
      carga.movimentado !== null,
  );
  if (validas.length === 0) {
    return null;
  }
  const total = validas.reduce((soma, carga) => soma + carga.total, 0);
  const movimentado = validas.reduce((soma, carga) => soma + carga.movimentado, 0);
  return {
    unidade: unidadeDasCargas(cargasPcn),
    total,
    movimentado,
    restante: validas.reduce((soma, carga) => soma + carga.restante, 0),
    progresso_pct: Math.round((movimentado / total) * 100 * 100) / 100,
    cargas,
  };
}

function enriquecerComLineup(navios: NavioAgora[], linhas: NavioLineup[]): void {
  const porProgramacao = new Map<string, NavioLineup>();
  const porNome = new Map<string, NavioLineup>();
  for (const linha of linhas) {
    if (linha.programacao !== null && !porProgramacao.has(linha.programacao)) {
      porProgramacao.set(linha.programacao, linha);
    }
    const chave = `${linha.secao}|${chaveNome(linha.navio)}`;
    if (!porNome.has(chave)) {
      porNome.set(chave, linha);
    }
  }
  for (const navio of navios) {
    const linha =
      (navio.programacao === null ? undefined : porProgramacao.get(navio.programacao)) ??
      porNome.get(`${navio.situacao}|${chaveNome(navio.navio)}`);
    if (linha === undefined) {
      continue;
    }
    navio.berco = navio.berco ?? linha.berco;
    navio.saida_prevista = navio.saida_prevista ?? linha.desatracacao;
    if (navio.situacao === "atracado") {
      navio.atracou_em = navio.atracou_em ?? linha.atracacao;
      navio.chegada_barra = navio.chegada_barra ?? linha.fundeio;
    } else if (navio.situacao === "na_barra") {
      navio.chegada_barra = navio.chegada_barra ?? linha.fundeio;
    } else {
      navio.eta = navio.eta ?? linha.fundeio;
    }
    navio.progresso_pct = progressoDoNavio(linha);
    navio.movimentacao = montarMovimentacao(linha, navio.cargas);
  }
}

function chaveDeOrdem(navio: NavioAgora): [number, string, string] {
  const momento = navio.atracou_em ?? navio.chegada_barra ?? navio.eta ?? "";
  return [ORDEM_SITUACAO.get(navio.situacao) ?? 0, momento, String(navio.duv)];
}

function compararNavios(a: NavioAgora, b: NavioAgora): number {
  const [ordemA, momentoA, duvA] = chaveDeOrdem(a);
  const [ordemB, momentoB, duvB] = chaveDeOrdem(b);
  return ordemA - ordemB || comparar(momentoA, momentoB) || comparar(duvA, duvB);
}

export function montarNavios(dados: DadosFontes, agora: Date): NavioAgora[] {
  const navios: NavioAgora[] = [];
  for (const [fonte, situacao] of FONTES_PCN) {
    const pagina = dados[fonte];
    for (const pcn of pagina?.navios ?? []) {
      if (situacao !== "na_barra" || recenteNaBarra(pcn, agora)) {
        navios.push(navioDePcn(pcn, situacao));
      }
    }
  }
  enriquecerComLineup(navios, dados.lineup ?? []);
  for (const navio of navios) {
    navio.agencia = normalizarEmpresa(navio.agencia);
    navio.operador = normalizarEmpresa(navio.operador);
  }
  const unicos = new Map<string, NavioAgora>();
  for (const navio of navios.sort(compararNavios)) {
    const chave = String(navio.duv);
    if (!unicos.has(chave)) {
      unicos.set(chave, navio);
    }
  }
  return [...unicos.values()];
}

function fonteAtualizadaEm(paginas: (PaginaPcn | undefined)[]): string | null {
  const datas = paginas.flatMap((pagina) =>
    pagina?.atualizadaEm === null || pagina === undefined ? [] : [pagina.atualizadaEm],
  );
  return datas.length === 0 ? null : datas.reduce((maior, data) => (data > maior ? data : maior));
}

export function montarCorpo(dados: DadosFontes, status: StatusPorFonte, agora: Date): string {
  const navios = montarNavios(dados, agora);
  const bercos: Berco[] = dados.bercos_agora ?? [];
  const agenda: EventoAgenda[] = dados.bercos_agenda ?? [];
  const contar = (valor: string): number => bercos.filter((berco) => berco.status === valor).length;
  const contarNavios = (valor: string): number =>
    navios.filter((navio) => navio.situacao === valor).length;
  return JSON.stringify({
    fonte_atualizada_em: fonteAtualizadaEm([dados.atracados, dados.barra, dados.esperados]),
    resumo: {
      atracados: contarNavios("atracado"),
      na_barra: contarNavios("na_barra"),
      esperados: contarNavios("esperado"),
      bercos_disponiveis: contar("disponivel"),
      bercos_manutencao: contar("manutencao"),
      bercos_indisponiveis: contar("indisponivel"),
    },
    navios,
    bercos,
    agenda_bercos: agenda,
    fontes: { ...status, sce: "sem_credencial" },
  });
}
