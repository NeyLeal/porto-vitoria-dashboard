import painelAbertos from "../amostras/sce/painel-abertos.html?bytes";
import painelEncerrados from "../amostras/sce/painel-encerrados.html?bytes";
import planejamentoVolume from "../amostras/sce/planejamento-volume.html?bytes";
import ternosConteiner from "../amostras/sce/ternos-conteiner.html?bytes";
import ternosVolume from "../amostras/sce/ternos-volume.html?bytes";
import type { DependenciasDeRede } from "../../src/coleta/rede.ts";

export const HOST = "https://sce-es.containersol.com.br";

export function formularioComToken(token: string): string {
  return `<html><body><form><input type="hidden" name="csrf_token" value="${token}"><input type="hidden" name="script_case_init" value="5555"><input type="hidden" name="nmgp_num_form" value="3"></form></body></html>`;
}

export const FORMULARIO = formularioComToken("tokenCSRF-1");

export interface Registro {
  url: string;
  caminho: string;
  metodo: string;
  cookie: string | null;
  corpo: string | null;
}

export interface Cenario {
  senhaAceita: boolean;
  painel: Uint8Array<ArrayBuffer>;
  encerrados: Uint8Array<ArrayBuffer>;
  sessaoValida: boolean;
  respostaDoPost: (() => Response) | null;
  respostaDe: ((registro: Registro) => Response | null) | null;
  viagensConteiner: Set<string>;
  cookieDaSessao: string;
  tokenDoFormulario: string;
  corpoDoLogin: string;
}

export function cenarioPadrao(): Cenario {
  return {
    senhaAceita: true,
    painel: painelAbertos,
    encerrados: painelEncerrados,
    sessaoValida: false,
    respostaDoPost: null,
    respostaDe: null,
    viagensConteiner: new Set(["8295"]),
    cookieDaSessao: "autenticada-1",
    tokenDoFormulario: "tokenCSRF-1",
    corpoDoLogin: '{"redirInfo":{"url":"menu"}}',
  };
}

export interface Simulador {
  deps: DependenciasDeRede;
  registros: Registro[];
  cenario: Cenario;
  avancar: (milissegundos: number) => void;
  agora: () => number;
  esperas: number[];
  zerar: () => void;
}

function pagina(bytes: Uint8Array<ArrayBuffer>, cabecalhos?: HeadersInit): Response {
  return new Response(bytes.slice(), { status: 200, headers: cabecalhos });
}

export function criarSimulador(inicio: number, cenario: Cenario = cenarioPadrao()): Simulador {
  let agora = inicio;
  let ultimaViagem = "";
  const registros: Registro[] = [];
  const esperas: number[] = [];
  const deps: DependenciasDeRede = {
    buscar: (url, init) => {
      const alvo = new URL(url);
      const cabecalhos = new Headers(init.headers);
      const registro: Registro = {
        url,
        caminho: `${alvo.pathname}${alvo.search}`,
        metodo: init.method ?? "GET",
        cookie: cabecalhos.get("Cookie"),
        corpo: typeof init.body === "string" ? init.body : null,
      };
      registros.push(registro);
      const encontrada = /vViagem=(\d+)/.exec(registro.caminho);
      if (encontrada?.[1] !== undefined) {
        ultimaViagem = encontrada[1];
      }
      return Promise.resolve(responder(cenario, registro, ultimaViagem));
    },
    pausa: (milissegundos) => {
      esperas.push(milissegundos);
      agora += milissegundos;
      return Promise.resolve();
    },
    relogio: () => agora,
    timeoutMs: 5000,
  };
  return {
    deps,
    registros,
    cenario,
    avancar: (milissegundos) => {
      agora += milissegundos;
    },
    agora: () => agora,
    esperas,
    zerar: () => {
      registros.length = 0;
      esperas.length = 0;
    },
  };
}

function redirecionarParaLogin(): Response {
  return new Response(null, { status: 302, headers: { Location: "/Login/" } });
}

function responder(cenario: Cenario, registro: Registro, ultimaViagem: string): Response {
  const sobrescrita = cenario.respostaDe?.(registro) ?? null;
  if (sobrescrita !== null) {
    return sobrescrita;
  }
  if (registro.caminho.startsWith("/Login/")) {
    if (registro.metodo === "POST") {
      if (cenario.respostaDoPost !== null) {
        return cenario.respostaDoPost();
      }
      if (cenario.senhaAceita) {
        cenario.sessaoValida = true;
        return new Response(cenario.corpoDoLogin, {
          status: 200,
          headers: { "Set-Cookie": `PHPSESSID=${cenario.cookieDaSessao}; path=/; HttpOnly` },
        });
      }
      return new Response('{"redirInfo":""}', { status: 200 });
    }
    return pagina(new TextEncoder().encode(formularioComToken(cenario.tokenDoFormulario)), { "Set-Cookie": "PHPSESSID=anonima-1; path=/" });
  }
  if (!cenario.sessaoValida || registro.cookie !== `PHPSESSID=${cenario.cookieDaSessao}`) {
    return redirecionarParaLogin();
  }
  if (registro.caminho.startsWith("/PainelViagem/")) {
    return pagina(registro.caminho.endsWith("vFiltroF=2") ? cenario.encerrados : cenario.painel);
  }
  if (registro.caminho.startsWith("/PainelViagemSession/")) {
    return pagina(new TextEncoder().encode("<html>ok</html>"));
  }
  if (registro.caminho.startsWith("/RelPlanejamentoVolume/")) {
    return pagina(planejamentoVolume);
  }
  if (registro.caminho.startsWith("/PainelTerno/")) {
    return pagina(cenario.viagensConteiner.has(ultimaViagem) ? ternosConteiner : ternosVolume);
  }
  return new Response("nao encontrado", { status: 404 });
}
