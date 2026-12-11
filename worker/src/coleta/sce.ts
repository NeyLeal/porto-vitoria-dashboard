import { FalhaSce } from "./tipos.ts";
import type { Etapa } from "./tipos.ts";

export const ORIGEM_SCE = "https://sce-es.containersol.com.br";
export const HOST_SCE = "sce-es.containersol.com.br";
export const USER_AGENT = "porto-worker/1.0";
export const NOME_COOKIE_SESSAO = "PHPSESSID";

export const CAMINHO_LOGIN = "/Login/";
export const CAMINHO_PAINEL_ABERTO = "/PainelViagem/PainelViagem.php?vFiltroF=1";
export const CAMINHO_PAINEL_ENCERRADO = "/PainelViagem/PainelViagem.php?vFiltroF=2";
export const CAMINHO_PLANEJAMENTO = "/RelPlanejamentoVolume/RelPlanejamentoVolume.php";
export const CAMINHO_TERNOS = "/PainelTerno/PainelTerno.php";

const VIAGEM_VALIDA = /^[0-9]{1,10}$/;
const COOKIE_VALOR_VALIDO = /^[A-Za-z0-9,-]{1,128}$/;
const TOKEN_VALIDO = /^[A-Za-z0-9_.-]{1,128}$/;

export function viagemValida(valor: string): boolean {
  return VIAGEM_VALIDA.test(valor);
}

export function tokenValido(valor: string): boolean {
  return TOKEN_VALIDO.test(valor);
}

export function valorDeCookieValido(valor: string): boolean {
  return COOKIE_VALOR_VALIDO.test(valor);
}

export function caminhoDaViagem(viagem: string, etapa: Etapa): string {
  if (!viagemValida(viagem)) {
    throw new FalhaSce("layout_mudou", etapa);
  }
  return `/PainelViagemSession/PainelViagemSession.php?vViagem=${encodeURIComponent(viagem)}`;
}

export function urlDoSce(caminho: string): string {
  return `${ORIGEM_SCE}${caminho}`;
}

export function origemConfere(url: string): boolean {
  if (!URL.canParse(url)) {
    return false;
  }
  const destino = new URL(url);
  return (
    destino.origin === ORIGEM_SCE &&
    destino.protocol === "https:" &&
    destino.hostname === HOST_SCE &&
    destino.port === "" &&
    destino.username === "" &&
    destino.password === ""
  );
}
