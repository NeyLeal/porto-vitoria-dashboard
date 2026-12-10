import { numero, ouNulo, textoLimpo } from "./texto.ts";
import { dataBrParaIso } from "./tempo.ts";
import { LayoutMudou } from "./tipos.ts";
import type { CargaLineup, NavioLineup } from "./tipos.ts";

const CABECA =
  /<td>\s{0,20}(\d)\s{0,20}-\s{0,20}[^<]{0,200}<\/td>|id="id_sc_field_([a-z_]{1,40}?)_(\d{1,10})"\s{0,20}>/gi;
const FECHO = "</span>";
const MAXIMO_CORPO = 2000;
const SECOES = new Map<string, string>([
  ["1", "atracado"],
  ["2", "na_barra"],
  ["3", "esperado"],
]);
const CAMPOS_NAVIO = new Set([
  "nr_programacao",
  "berco",
  "navio",
  "sit",
  "fundeio",
  "atracao",
  "desatracacao",
  "agencia",
]);
const CAMPOS_CARGA = new Set(["nome_operador", "ds_mercad", "programado", "progress_bar"]);
const PERCENTUAL = /(\d{1,12}(?:[.,]\d{1,12})?)\s{0,20}%/;

function progresso(valor: string): number | null {
  const encontrado = PERCENTUAL.exec(valor)?.[1];
  return encontrado === undefined ? null : numero(encontrado);
}

function maiorProgresso(cargas: CargaLineup[]): number | null {
  const valores = cargas.flatMap((carga) => (carga.progressoPct === null ? [] : [carga.progressoPct]));
  return valores.length === 0 ? null : Math.max(...valores);
}

export function progressoDoNavio(navio: NavioLineup): number | null {
  return maiorProgresso(navio.cargas);
}

function preencherNavio(navio: NavioLineup, campo: string, valor: string): void {
  if (campo === "nr_programacao") {
    navio.programacao = ouNulo(valor);
  } else if (campo === "berco") {
    navio.berco = ouNulo(valor);
  } else if (campo === "navio") {
    navio.navio = ouNulo(valor);
  } else if (campo === "sit") {
    navio.situacaoProgramacao = ouNulo(valor);
  } else if (campo === "fundeio") {
    navio.fundeio = dataBrParaIso(valor);
  } else if (campo === "atracao") {
    navio.atracacao = dataBrParaIso(valor);
  } else if (campo === "desatracacao") {
    navio.desatracacao = dataBrParaIso(valor);
  } else {
    navio.agencia = ouNulo(valor);
  }
}

function preencherCarga(carga: CargaLineup, campo: string, valor: string, bruto: string): void {
  if (campo === "nome_operador") {
    carga.operador = ouNulo(valor);
  } else if (campo === "ds_mercad") {
    carga.mercadoria = ouNulo(valor);
  } else if (campo === "programado") {
    carga.quantidade = numero(valor);
  } else {
    carga.progressoPct = progresso(textoLimpo(bruto));
  }
}

function novoNavio(secao: string): NavioLineup {
  return {
    secao,
    programacao: null,
    berco: null,
    navio: null,
    situacaoProgramacao: null,
    fundeio: null,
    atracacao: null,
    desatracacao: null,
    agencia: null,
    cargas: [],
  };
}

export function interpretarLineup(conteudo: string): NavioLineup[] {
  if (!conteudo.toUpperCase().includes("LINEUP")) {
    throw new LayoutMudou("título do lineup ausente");
  }
  const navios: NavioLineup[] = [];
  let secao: string | null = null;
  let atual: NavioLineup | null = null;
  let cargas = new Map<string, CargaLineup>();
  let proximoFecho = -2;
  CABECA.lastIndex = 0;
  for (let achado = CABECA.exec(conteudo); achado !== null; achado = CABECA.exec(conteudo)) {
    const [, marcador, nomeCampo, indice] = achado;
    if (marcador !== undefined) {
      secao = SECOES.get(marcador) ?? null;
      continue;
    }
    if (nomeCampo === undefined || indice === undefined) {
      continue;
    }
    const inicioCorpo = CABECA.lastIndex;
    if (proximoFecho !== -1 && proximoFecho < inicioCorpo) {
      proximoFecho = conteudo.indexOf(FECHO, inicioCorpo);
    }
    if (proximoFecho === -1) {
      break;
    }
    if (proximoFecho - inicioCorpo > MAXIMO_CORPO) {
      continue;
    }
    const bruto = conteudo.slice(inicioCorpo, proximoFecho);
    CABECA.lastIndex = proximoFecho + FECHO.length;
    const campo = nomeCampo.toLowerCase();
    const valor = textoLimpo(bruto);
    if (CAMPOS_NAVIO.has(campo)) {
      if (campo === "nr_programacao") {
        if (secao === null) {
          throw new LayoutMudou("linha do lineup fora de uma seção");
        }
        atual = novoNavio(secao);
        navios.push(atual);
        cargas = new Map();
      }
      if (atual === null) {
        throw new LayoutMudou("campo do navio antes da programação");
      }
      preencherNavio(atual, campo, valor);
    } else if (CAMPOS_CARGA.has(campo)) {
      if (atual === null) {
        throw new LayoutMudou("carga antes da programação");
      }
      let carga = cargas.get(indice);
      if (carga === undefined) {
        carga = { operador: null, mercadoria: null, quantidade: null, progressoPct: null };
        cargas.set(indice, carga);
        atual.cargas.push(carga);
      }
      preencherCarga(carga, campo, valor, bruto);
    }
  }
  if (navios.some((navio) => navio.programacao === null || navio.navio === null)) {
    throw new LayoutMudou("linha do lineup sem programação ou navio");
  }
  return navios;
}
