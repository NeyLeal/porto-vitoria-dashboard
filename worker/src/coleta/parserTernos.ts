import { entre } from "./html.ts";
import { diaParaData, eTurno } from "./tempo.ts";
import { inteiroComVirgula, textoLimpo } from "./texto.ts";
import { FalhaSce } from "./tipos.ts";
import type { LinhaProducao } from "./tipos.ts";

export const MAXIMO_LINHAS_PRODUCAO = 500;

const MARCADORES = [
  { tipo: "dia", texto: 'class="cdiatit">' },
  { tipo: "periodo", texto: 'class="cpertit">' },
  { tipo: "equipe", texto: 'class="ctertit">' },
] as const;

const EQUIPE_VALIDA = /^[A-Za-z0-9]{1,8}$/;
const DIA_VALIDO = /^[0-9]{1,2}$/;

function falha(): FalhaSce {
  return new FalhaSce("layout_mudou", "ternos");
}

function quantidades(corpo: string): { unidades: number | null; kg: number | null } {
  const primeira = corpo.indexOf("<br>");
  if (primeira === -1) {
    return { unidades: null, kg: null };
  }
  const segunda = corpo.indexOf("<br>", primeira + 4);
  const linha = textoLimpo(corpo.slice(primeira + 4, segunda === -1 ? corpo.length : segunda));
  const barra = linha.indexOf("/");
  if (barra === -1) {
    return { unidades: null, kg: null };
  }
  const unidades = inteiroComVirgula(linha.slice(0, barra));
  const kg = inteiroComVirgula(linha.slice(barra + 1));
  return unidades === null || kg === null ? { unidades: null, kg: null } : { unidades, kg };
}

export function analisarTernos(html: string, referencia: Date): LinhaProducao[] {
  const linhas: LinhaProducao[] = [];
  let data: string | null = null;
  let periodo: string | null = null;
  let posicao = 0;
  let encontrouDia = false;
  for (;;) {
    let proximo: { tipo: (typeof MARCADORES)[number]["tipo"]; indice: number; texto: string } | null = null;
    for (const marcador of MARCADORES) {
      const indice = html.indexOf(marcador.texto, posicao);
      if (indice !== -1 && (proximo === null || indice < proximo.indice)) {
        proximo = { tipo: marcador.tipo, indice, texto: marcador.texto };
      }
    }
    if (proximo === null) {
      break;
    }
    const conteudo = entre(html, proximo.indice, proximo.texto, "</div>");
    if (conteudo === null) {
      throw falha();
    }
    posicao = conteudo.fim;
    const texto = textoLimpo(conteudo.valor);
    if (proximo.tipo === "dia") {
      encontrouDia = true;
      data = DIA_VALIDO.test(texto) ? diaParaData(Number(texto), referencia) : null;
      periodo = null;
      continue;
    }
    if (proximo.tipo === "periodo") {
      periodo = eTurno(texto) ? texto : null;
      continue;
    }
    const equipe = texto.startsWith("#") ? texto.slice(1) : texto;
    const corpo = entre(html, posicao, 'class="ctercorpo">', "</div>");
    if (corpo === null || data === null || periodo === null || !EQUIPE_VALIDA.test(equipe)) {
      continue;
    }
    posicao = corpo.fim;
    if (linhas.length >= MAXIMO_LINHAS_PRODUCAO) {
      throw falha();
    }
    linhas.push({ data, periodo, porao: equipe, ...quantidades(corpo.valor) });
  }
  if (!encontrouDia && !html.includes("div_session_write")) {
    throw falha();
  }
  return linhas;
}
