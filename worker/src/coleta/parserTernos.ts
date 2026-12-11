import { depoisDaTagComAtributo, entre, fimDaTag, proximoAtributo } from "./html.ts";
import { diaParaData, eTurno } from "./tempo.ts";
import { inteiroComVirgula, textoLimpo } from "./texto.ts";
import { FalhaSce } from "./tipos.ts";
import type { LinhaProducao } from "./tipos.ts";

export const MAXIMO_LINHAS_PRODUCAO = 500;
const MAXIMO_MARCADORES = 4000;

const TIPOS_DE_CLASSE = new Map<string, "dia" | "periodo" | "equipe">([
  ["cdiatit", "dia"],
  ["cpertit", "periodo"],
  ["ctertit", "equipe"],
]);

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
  let marcadores = 0;
  for (;;) {
    const atributo = proximoAtributo(html, posicao, "class");
    if (atributo === null) {
      break;
    }
    posicao = atributo.fim;
    const tipo = TIPOS_DE_CLASSE.get(atributo.valor);
    const aposTag = tipo === undefined ? null : fimDaTag(html, atributo.fim);
    if (tipo === undefined || aposTag === null) {
      continue;
    }
    marcadores += 1;
    if (marcadores > MAXIMO_MARCADORES) {
      throw falha();
    }
    const conteudo = entre(html, aposTag, "", "</div>");
    if (conteudo === null) {
      throw falha();
    }
    posicao = conteudo.fim;
    const texto = textoLimpo(conteudo.valor);
    if (tipo === "dia") {
      encontrouDia = true;
      data = DIA_VALIDO.test(texto) ? diaParaData(Number(texto), referencia) : null;
      periodo = null;
      continue;
    }
    if (tipo === "periodo") {
      periodo = eTurno(texto) ? texto : null;
      continue;
    }
    const equipe = texto.startsWith("#") ? texto.slice(1) : texto;
    if (data === null || periodo === null || !EQUIPE_VALIDA.test(equipe)) {
      continue;
    }
    const aposCorpo = depoisDaTagComAtributo(html, posicao, "class", "ctercorpo");
    const corpo = aposCorpo === null ? null : entre(html, aposCorpo, "", "</div>");
    if (corpo === null) {
      break;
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
