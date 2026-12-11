import { temTagComAtributo } from "./html.ts";

const TEXTOS_NAO_AUTORIZADO = ["Usuário não autorizado", "Usu&aacute;rio n&atilde;o autorizado"];
const FORMULARIOS_SEM_SESSAO = ["Fseg", "F1"];

export function paginaSemSessao(html: string, marcadorMenu: string | null): boolean {
  if (marcadorMenu !== null && html.includes(marcadorMenu)) {
    return false;
  }
  if (TEXTOS_NAO_AUTORIZADO.some((texto) => html.includes(texto))) {
    return true;
  }
  return FORMULARIOS_SEM_SESSAO.some((nome) => temTagComAtributo(html, "name", nome) || temTagComAtributo(html, "id", nome));
}
