import { dividirPorTag } from "./marcacao.ts";
import {
  numero,
  ouNulo,
  quantidadeEUnidade,
  semPontoFinal,
  terminalPorCais,
  textoLimpo,
} from "./texto.ts";
import { dataBrParaIso, datasBrParaIso } from "./tempo.ts";
import { LayoutMudou } from "./tipos.ts";
import type { Carga, NavioPcn, PaginaPcn } from "./tipos.ts";

const INICIO_LINHA = /<tr\b/gi;
const VALIGN_TOP = /valign=['"]?top['"]?/i;
const INICIO_CELULA = /<td\b/gi;
const QUEBRA = /<br\s{0,20}\/?>/i;
const QUEBRA_GLOBAL = /<br\s{0,20}\/?>/gi;
const DUV = /DUV:\s{0,20}(\d{1,30})/;
const BLOCO_NAVIO = /<b>(?!\s{0,20}DUV)([^<]*)<br\s{0,20}\/?>([^<]*)<br\s{0,20}\/?>([^<]*)<\/b>/i;
const BANDEIRA = /Bandeira:\s{0,20}([^<]*)/;
const COMPRIMENTO = /Compr\.:\s{0,20}(\d{1,10})/;
const CALADO_CHEGADA = /Cal\.\s{0,20}Cheg\.:\s{0,20}([^\s<]{1,50})/;
const CALADO_SAIDA = /Cal\.\s{0,20}Sa[^:]{1,3}da:\s{0,20}([^\s<]{1,50})/;
const ATUALIZACAO = /[ÚU]ltima atualiza\S{1,8}\s{1,20}(\d{2}\/\d{2}\/\d{4}\s{1,20}\d{2}:\d{2}(?::\d{2})?)/;
const COLUNAS_ESPERADAS = ["NAVIO", "OPERA"];
const CELULAS_MINIMAS = 4;
const CAMPOS_POR_CARGA = 5;

function partesDaCelula(celula: string): string[] {
  return celula.split(QUEBRA).map(textoLimpo);
}

function cargasDaCelula(celula: string): Carga[] {
  const partes = partesDaCelula(celula);
  const cargas: Carga[] = [];
  for (let inicio = 0; inicio < partes.length; inicio += CAMPOS_POR_CARGA) {
    const operacao = ouNulo(partes[inicio] ?? "");
    if (operacao === null) {
      continue;
    }
    const produto = partes[inicio + 1] ?? "";
    const barra = produto.lastIndexOf("/");
    const mercadoria = barra === -1 ? produto : produto.slice(0, barra);
    const quantidadeBruta = barra === -1 ? "" : produto.slice(barra + 1);
    const { quantidade, unidade } = quantidadeEUnidade(quantidadeBruta);
    cargas.push({
      operacao: operacao.toLowerCase(),
      mercadoria: semPontoFinal(mercadoria),
      quantidade,
      unidade,
      embalagem: semPontoFinal(partes[inicio + 2] ?? ""),
    });
  }
  return cargas;
}

function celulasDoSegmento(segmento: string): string[] {
  return dividirPorTag(segmento, INICIO_CELULA, () => true).slice(1);
}

function navioDoSegmento(segmento: string): NavioPcn {
  const celulas = celulasDoSegmento(segmento);
  const primeira = celulas[0];
  const segunda = celulas[1];
  const terceira = celulas[2];
  const quarta = celulas[3];
  if (
    celulas.length < CELULAS_MINIMAS ||
    primeira === undefined ||
    segunda === undefined ||
    terceira === undefined ||
    quarta === undefined
  ) {
    throw new LayoutMudou("linha com menos de 4 colunas");
  }
  const bloco = BLOCO_NAVIO.exec(primeira);
  if (bloco === null) {
    throw new LayoutMudou("bloco do navio ausente");
  }
  const bandeira = BANDEIRA.exec(primeira)?.[1];
  const comprimento = COMPRIMENTO.exec(primeira)?.[1];
  const caladoChegada = CALADO_CHEGADA.exec(primeira)?.[1];
  const caladoSaida = CALADO_SAIDA.exec(primeira)?.[1];
  const agenciaCaisOperador = [...partesDaCelula(segunda), "", "", "", "", ""];
  const cais = semPontoFinal(agenciaCaisOperador[2] ?? "");
  const datas = datasBrParaIso(textoLimpo(terceira.replace(QUEBRA_GLOBAL, " | ")));
  return {
    duv: DUV.exec(primeira)?.[1] ?? null,
    identificador: semPontoFinal(textoLimpo(bloco[1] ?? "")),
    berco: semPontoFinal(textoLimpo(bloco[2] ?? "")),
    navio: semPontoFinal(textoLimpo(bloco[3] ?? "")),
    bandeira: bandeira === undefined ? null : ouNulo(textoLimpo(bandeira)),
    comprimentoM: comprimento === undefined ? null : numero(comprimento),
    caladoChegada: caladoChegada === undefined ? null : ouNulo(caladoChegada),
    caladoSaida: caladoSaida === undefined ? null : ouNulo(caladoSaida),
    agencia: semPontoFinal(agenciaCaisOperador[0] ?? ""),
    cais,
    operador: semPontoFinal(agenciaCaisOperador[4] ?? ""),
    data1: datas[0] ?? null,
    data2: datas[1] ?? null,
    terminal: terminalPorCais(cais),
    cargas: cargasDaCelula(quarta),
  };
}

export function interpretarPcn(conteudo: string): PaginaPcn {
  const partes = dividirPorTag(conteudo, INICIO_LINHA, (tag) => VALIGN_TOP.test(tag));
  const cabecalhoTexto = textoLimpo(partes[0] ?? "");
  const atualizacao = ATUALIZACAO.exec(cabecalhoTexto);
  if (atualizacao === null) {
    throw new LayoutMudou("data de atualização ausente");
  }
  const cabecalho = cabecalhoTexto.toUpperCase();
  if (!COLUNAS_ESPERADAS.every((coluna) => cabecalho.includes(coluna))) {
    throw new LayoutMudou("cabeçalho sem as colunas esperadas");
  }
  const segmentos = partes.slice(1);
  const ultimo = segmentos.length - 1;
  if (ultimo >= 0) {
    segmentos[ultimo] = (segmentos[ultimo] ?? "").split("</table>", 1)[0] ?? "";
  }
  return {
    atualizadaEm: dataBrParaIso(atualizacao[1] ?? null),
    navios: segmentos.map(navioDoSegmento),
  };
}
