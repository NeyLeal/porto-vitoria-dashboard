import { celulas, conteudoDaTag, entre } from "./html.ts";
import { bercoETerminal, navioDe } from "./normalizacao.ts";
import { viagemValida } from "./sce.ts";
import { inteiroComPonto, semAcentos, textoLimpo, textoSeguro } from "./texto.ts";
import { dataBrParaIso } from "./tempo.ts";
import { FalhaSce } from "./tipos.ts";
import type { CartaoPainel, Etapa, Quantidade, TipoOperacao } from "./tipos.ts";

export const MAXIMO_OPERACOES = 200;

const MARCADOR_VIAGEM = 'data-viagem="';
const MARCADOR_ROTULO = 'class="label">';
const MAXIMO_ID = 16;

const TIPOS = new Map<string, TipoOperacao>([
  ["Vol", "volume"],
  ["Con", "conteiner"],
  ["Car", "veiculo"],
]);

function falhaDeLayout(etapa: Etapa): FalhaSce {
  return new FalhaSce("layout_mudou", etapa);
}

function quantidade(segmento: string, rotulo: string, etapa: Etapa): Quantidade {
  const posicao = segmento.indexOf(rotulo);
  if (posicao === -1) {
    throw falhaDeLayout(etapa);
  }
  const colunas = celulas(segmento, posicao + rotulo.length, 2);
  if (colunas === null) {
    throw falhaDeLayout(etapa);
  }
  return { unidades: inteiroComPonto(colunas[0] ?? ""), kg: inteiroComPonto(colunas[1] ?? "") };
}

function rotulos(segmento: string): Map<string, string> {
  const encontrados = new Map<string, string>();
  let posicao = 0;
  for (;;) {
    const rotulo = entre(segmento, posicao, MARCADOR_ROTULO, "</span>");
    if (rotulo === null) {
      break;
    }
    const valor = entre(segmento, rotulo.fim, "", "</p>");
    if (valor === null) {
      break;
    }
    const chave = semAcentos(textoLimpo(rotulo.valor).replace(/:$/, "").trim());
    if (!encontrados.has(chave)) {
      encontrados.set(chave, valor.valor);
    }
    posicao = valor.fim;
  }
  return encontrados;
}

function analisarCartao(segmento: string, viagem: string, etapa: Etapa): CartaoPainel | null {
  const titulo = entre(segmento, 0, "<h2>", "</h2>");
  if (titulo === null) {
    return null;
  }
  const nomeSce = textoSeguro(titulo.valor);
  if (nomeSce === null) {
    return null;
  }
  const marcaTipo = entre(segmento, titulo.fim, "<span", "</span>");
  const tipo = marcaTipo === null ? undefined : TIPOS.get(textoLimpo(conteudoDaTag(marcaTipo.valor)));
  if (tipo === undefined) {
    return null;
  }
  const campos = rotulos(segmento);
  const textoDe = (chave: string): string | null => {
    const bruto = campos.get(chave);
    return bruto === undefined ? null : textoSeguro(bruto);
  };
  const { berco, terminal } = bercoETerminal(textoDe("berco"));
  const inicioTexto = textoDe("inicio");
  const colunaTitulo = entre(segmento, Math.max(0, segmento.indexOf("<thead>")), "<th", "</th>");
  const etiqueta = colunaTitulo === null ? null : textoSeguro(conteudoDaTag(colunaTitulo.valor));
  return {
    viagem,
    nomeSce,
    navio: navioDe(titulo.valor, nomeSce),
    tipo,
    operador: textoDe("operador"),
    berco,
    terminal,
    inicio: inicioTexto === null ? null : dataBrParaIso(inicioTexto),
    ultimaRequisicao: textoDe("ult. req."),
    etiqueta,
    previsto: quantidade(segmento, "Previsto:</td>", etapa),
    realizado: quantidade(segmento, "Realizado:</td>", etapa),
    saldo: quantidade(segmento, "Saldo:</td>", etapa),
  };
}

export function analisarPainel(html: string, marcadorMenu: string, etapa: Etapa): CartaoPainel[] {
  if (!html.includes(marcadorMenu)) {
    throw falhaDeLayout(etapa);
  }
  const inicios: number[] = [];
  let posicao = html.indexOf(MARCADOR_VIAGEM);
  while (posicao !== -1) {
    inicios.push(posicao);
    if (inicios.length > MAXIMO_OPERACOES) {
      throw falhaDeLayout(etapa);
    }
    posicao = html.indexOf(MARCADOR_VIAGEM, posicao + MARCADOR_VIAGEM.length);
  }
  const cartoes: CartaoPainel[] = [];
  const vistos = new Set<string>();
  inicios.forEach((inicio, indice) => {
    const comecoValor = inicio + MARCADOR_VIAGEM.length;
    const fimValor = html.indexOf('"', comecoValor);
    if (fimValor === -1 || fimValor - comecoValor > MAXIMO_ID) {
      return;
    }
    const viagem = html.slice(comecoValor, fimValor);
    if (!viagemValida(viagem) || vistos.has(viagem)) {
      return;
    }
    const cartao = analisarCartao(html.slice(fimValor, inicios[indice + 1] ?? html.length), viagem, etapa);
    if (cartao !== null) {
      vistos.add(viagem);
      cartoes.push(cartao);
    }
  });
  if (inicios.length > 0 && cartoes.length === 0) {
    throw falhaDeLayout(etapa);
  }
  return cartoes;
}
