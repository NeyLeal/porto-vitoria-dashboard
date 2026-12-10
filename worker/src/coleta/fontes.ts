import { interpretarAgenda, interpretarBercosAgora } from "./parserJson.ts";
import { interpretarLineupRecortado } from "./parserLineup.ts";
import { interpretarPcn } from "./parserPcn.ts";
import { dataDoDia } from "./tempo.ts";
import { nomeDeErro } from "../registro.ts";
import { FalhaFonte, LayoutMudou } from "./tipos.ts";
import type { DadoDeFonte, FonteId } from "./tipos.ts";
import { validarAgenda, validarBercos, validarLineup, validarPaginaPcn } from "./validacao.ts";

export const BASE = "https://service.vports.com.br/online";
export const USER_AGENT =
  "porto-vitoria-dashboard-worker/1.0 (+https://github.com/NeyLeal/porto-vitoria-dashboard)";
export const LIMITE_BYTES = 8 * 1024 * 1024;
export const LIMITE_PARSE_BYTES = 2 * 1024 * 1024;
export const TIMEOUT_MS = 20000;
export const TENTATIVAS = 2;
export const PAUSA_ENTRE_TENTATIVAS_MS = 2000;
export const DIAS_AGENDA = 30;

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export interface DependenciasDeRede {
  buscar: Buscar;
  pausa: (milissegundos: number) => Promise<void>;
  timeoutMs: number;
}

export interface DefinicaoFonte {
  id: FonteId;
  url: (agora: Date) => string;
  codificacao: string;
  interpretar: (conteudo: string) => DadoDeFonte;
}

export const FONTES: readonly DefinicaoFonte[] = [
  {
    id: "atracados",
    url: () => `${BASE}/pcn/pcn.php?operacao=Atracado`,
    codificacao: "utf-8",
    interpretar: (conteudo) => validarPaginaPcn(interpretarPcn(conteudo)),
  },
  {
    id: "barra",
    url: () => `${BASE}/pcn/pcn.php?operacao=Na_Barra`,
    codificacao: "utf-8",
    interpretar: (conteudo) => validarPaginaPcn(interpretarPcn(conteudo)),
  },
  {
    id: "esperados",
    url: () => `${BASE}/pcn/pcn.php?operacao=esperado`,
    codificacao: "utf-8",
    interpretar: (conteudo) => validarPaginaPcn(interpretarPcn(conteudo)),
  },
  {
    id: "lineup",
    url: () => `${BASE}/sgp/Lineup/`,
    codificacao: "iso-8859-1",
    interpretar: (conteudo) => validarLineup(interpretarLineupRecortado(conteudo)),
  },
  {
    id: "bercos_agora",
    url: () => `${BASE}/sgp/PainelOperacionalBercos_Site/?action=getDados`,
    codificacao: "utf-8",
    interpretar: (conteudo) => validarBercos(interpretarBercosAgora(conteudo)),
  },
  {
    id: "bercos_agenda",
    url: (agora) =>
      `${BASE}/sgp/DisponibilidadeBercosWeb/?action=getDados&data=${dataDoDia(agora)}&dias=${String(DIAS_AGENDA)}&tipo=dias&cais=`,
    codificacao: "utf-8",
    interpretar: (conteudo) => validarAgenda(interpretarAgenda(conteudo)),
  },
];

const HOST_VPORTS = "service.vports.com.br";
const PREFIXO_CAMINHO = "/online/";
const MAXIMO_SALTOS = 3;
const MAXIMO_LOCATION = 2048;
const MAXIMO_COOKIES = 8;
const REDIRECIONAMENTOS = new Set([301, 302, 303, 307, 308]);
const COOKIE_VALIDO = /^[A-Za-z0-9_.-]{1,64}=[\x21-\x3a\x3c-\x7e]{0,512}$/;

function aoCancelar(sinal: AbortSignal): Promise<never> {
  return new Promise<never>((_, rejeitar) => {
    const cancelar = (): void => {
      rejeitar(new FalhaFonte("tempo_esgotado"));
    };
    if (sinal.aborted) {
      cancelar();
      return;
    }
    sinal.addEventListener("abort", cancelar, { once: true });
  });
}

function limitarPeloSinal<T>(promessa: Promise<T>, sinal: AbortSignal): Promise<T> {
  return Promise.race([promessa, aoCancelar(sinal)]);
}

async function lerCorpo(resposta: Response, sinal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const declarado = resposta.headers.get("content-length");
  if (declarado !== null && Number(declarado) > LIMITE_BYTES) {
    await resposta.body?.cancel();
    throw new FalhaFonte("grande_demais", resposta.status);
  }
  if (resposta.body === null) {
    throw new FalhaFonte("vazio", resposta.status);
  }
  const leitor = (resposta.body as ReadableStream<Uint8Array>).getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await limitarPeloSinal(leitor.read(), sinal);
      if (done) {
        break;
      }
      total += value.length;
      if (total > LIMITE_BYTES) {
        throw new FalhaFonte("grande_demais", resposta.status);
      }
      pedacos.push(value);
    }
  } catch (erro) {
    await leitor.cancel().catch(() => undefined);
    throw erro;
  }
  if (total === 0) {
    throw new FalhaFonte("vazio", resposta.status);
  }
  const unico = pedacos[0];
  if (pedacos.length === 1 && unico !== undefined && unico.byteOffset === 0 && unico.buffer.byteLength === total) {
    return unico as Uint8Array<ArrayBuffer>;
  }
  const juntos = new Uint8Array(total);
  let posicao = 0;
  for (const pedaco of pedacos) {
    juntos.set(pedaco, posicao);
    posicao += pedaco.length;
  }
  return juntos;
}

function localDoDestino(location: string, base: string): string | null {
  try {
    const url = new URL(location.slice(0, MAXIMO_LOCATION), base);
    return `${url.host}${url.pathname}`;
  } catch {
    return null;
  }
}

function destinoSeguro(resposta: Response, atual: string): URL {
  const location = resposta.headers.get("location");
  if (location === null || location === "") {
    throw new FalhaFonte("redirecionamento_recusado", resposta.status);
  }
  const local = localDoDestino(location, atual);
  if (location.length > MAXIMO_LOCATION) {
    throw new FalhaFonte("redirecionamento_recusado", resposta.status, local);
  }
  let destino: URL;
  try {
    destino = new URL(location, atual);
  } catch {
    throw new FalhaFonte("redirecionamento_recusado", resposta.status, local);
  }
  const permitido =
    destino.protocol === "https:" &&
    destino.hostname === HOST_VPORTS &&
    destino.port === "" &&
    destino.username === "" &&
    destino.password === "" &&
    destino.pathname.startsWith(PREFIXO_CAMINHO);
  if (!permitido) {
    throw new FalhaFonte("redirecionamento_recusado", resposta.status, local);
  }
  destino.hash = "";
  return destino;
}

function guardarCookies(resposta: Response, jarra: Map<string, string>): void {
  for (const bruto of resposta.headers.getSetCookie()) {
    const par = (bruto.split(";", 1)[0] ?? "").trim();
    const igual = par.indexOf("=");
    if (igual > 0 && COOKIE_VALIDO.test(par) && (jarra.size < MAXIMO_COOKIES || jarra.has(par.slice(0, igual)))) {
      jarra.set(par.slice(0, igual), par);
    }
  }
}

function cabecalhosDoPedido(jarra: Map<string, string>): Record<string, string> {
  const base: Record<string, string> = { "User-Agent": USER_AGENT, Accept: "text/html,application/json" };
  if (jarra.size > 0) {
    base["Cookie"] = [...jarra.values()].join("; ");
  }
  return base;
}

async function baixarUmaVez(url: string, deps: DependenciasDeRede): Promise<Uint8Array<ArrayBuffer>> {
  const sinal = AbortSignal.timeout(deps.timeoutMs);
  const visitadas = new Set<string>([url]);
  const jarra = new Map<string, string>();
  let atual = url;
  try {
    for (let seguidos = 0; ; seguidos += 1) {
      const resposta = await limitarPeloSinal(
        deps.buscar(atual, {
          method: "GET",
          redirect: "manual",
          signal: sinal,
          headers: cabecalhosDoPedido(jarra),
        }),
        sinal,
      );
      if (!REDIRECIONAMENTOS.has(resposta.status)) {
        if (resposta.status !== 200) {
          await resposta.body?.cancel();
          throw new FalhaFonte("http_status", resposta.status);
        }
        return await lerCorpo(resposta, sinal);
      }
      await resposta.body?.cancel().catch(() => undefined);
      if (seguidos >= MAXIMO_SALTOS) {
        throw new FalhaFonte("redirecionamento_recusado", resposta.status);
      }
      const destino = destinoSeguro(resposta, atual);
      if (visitadas.has(destino.href)) {
        throw new FalhaFonte("laco_redirecionamento", resposta.status, `${destino.host}${destino.pathname}`);
      }
      guardarCookies(resposta, jarra);
      visitadas.add(destino.href);
      atual = destino.href;
    }
  } catch (erro) {
    if (erro instanceof FalhaFonte) {
      throw erro;
    }
    throw new FalhaFonte(sinal.aborted ? "tempo_esgotado" : "rede", 0, null, nomeDeErro(erro));
  }
}

export async function baixar(url: string, deps: DependenciasDeRede): Promise<Uint8Array<ArrayBuffer>> {
  let ultima: FalhaFonte = new FalhaFonte("rede");
  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa += 1) {
    try {
      return await baixarUmaVez(url, deps);
    } catch (erro) {
      ultima = erro instanceof FalhaFonte ? erro : new FalhaFonte("rede");
      if (tentativa < TENTATIVAS) {
        await deps.pausa(PAUSA_ENTRE_TENTATIVAS_MS);
      }
    }
  }
  throw ultima;
}

export function decodificar(bytes: Uint8Array, codificacao: string): string {
  if (bytes.length > LIMITE_PARSE_BYTES) {
    throw new LayoutMudou("conteúdo maior que o esperado");
  }
  try {
    return new TextDecoder(codificacao, { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new LayoutMudou("codificação inesperada");
  }
}
