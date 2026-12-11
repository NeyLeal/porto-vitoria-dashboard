import { CAMINHO_LOGIN, NOME_COOKIE_SESSAO, USER_AGENT, origemConfere, urlDoSce, valorDeCookieValido } from "./sce.ts";
import { FalhaSce } from "./tipos.ts";
import type { Etapa } from "./tipos.ts";

export const TIMEOUT_MS = 20000;
export const LIMITE_BYTES = 2 * 1024 * 1024;
export const LIMITE_RESPOSTA_LOGIN_BYTES = 65536;
export const MAXIMO_SALTOS = 3;
export const MAXIMO_REQUISICOES = 16;
export const INTERVALO_MS = 500;
export const ORCAMENTO_MS = 45000;

const MAXIMO_LOCATION = 2048;
const REDIRECIONAMENTOS = new Set([301, 302, 303, 307, 308]);

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export interface InfoRequisicao {
  etapa: Etapa;
  caminho: string;
  status: number | null;
  ms: number;
  bytes: number | null;
  saltos: number;
  viagem: string | null;
}

export interface ObservadorDeRede {
  requisicao: (info: InfoRequisicao) => void;
}

export interface DependenciasDeRede {
  buscar: Buscar;
  pausa: (milissegundos: number) => Promise<void>;
  relogio: () => number;
  timeoutMs: number;
  criarSinal?: (milissegundos: number) => AbortSignal;
  observador?: ObservadorDeRede;
}

export interface Pagina {
  bytes: Uint8Array<ArrayBuffer>;
  caminho: string;
}

export interface RespostaDeEnvio {
  status: number;
  texto: string;
}

export function sessaoDosCabecalhos(cabecalhos: readonly string[]): string | null | false {
  let encontrado: string | null = null;
  for (const bruto of cabecalhos) {
    const par = (bruto.split(";", 1)[0] ?? "").trim();
    const igual = par.indexOf("=");
    if (igual <= 0 || par.slice(0, igual).trim() !== NOME_COOKIE_SESSAO) {
      continue;
    }
    const valor = par.slice(igual + 1).trim();
    if (!valorDeCookieValido(valor)) {
      return false;
    }
    encontrado = valor;
  }
  return encontrado;
}

function aoCancelar(sinal: AbortSignal, etapa: Etapa): Promise<never> {
  return new Promise<never>((_, rejeitar) => {
    const cancelar = (): void => {
      rejeitar(new FalhaSce("tempo_esgotado", etapa));
    };
    if (sinal.aborted) {
      cancelar();
      return;
    }
    sinal.addEventListener("abort", cancelar, { once: true });
  });
}

function limitarPeloSinal<T>(promessa: Promise<T>, sinal: AbortSignal, etapa: Etapa): Promise<T> {
  return Promise.race([promessa, aoCancelar(sinal, etapa)]);
}

async function lerCorpo(
  resposta: Response,
  sinal: AbortSignal,
  etapa: Etapa,
  limite: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declarado = resposta.headers.get("content-length");
  if (declarado !== null && Number(declarado) > limite) {
    await resposta.body?.cancel();
    throw new FalhaSce("grande_demais", etapa, resposta.status);
  }
  if (resposta.body === null) {
    throw new FalhaSce("vazio", etapa, resposta.status);
  }
  const leitor = (resposta.body as ReadableStream<Uint8Array>).getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await limitarPeloSinal(leitor.read(), sinal, etapa);
      if (done) {
        break;
      }
      total += value.length;
      if (total > limite) {
        throw new FalhaSce("grande_demais", etapa, resposta.status);
      }
      pedacos.push(value);
    }
  } catch (erro) {
    await leitor.cancel().catch(() => undefined);
    throw erro;
  }
  if (total === 0) {
    throw new FalhaSce("vazio", etapa, resposta.status);
  }
  const juntos = new Uint8Array(total);
  let posicao = 0;
  for (const pedaco of pedacos) {
    juntos.set(pedaco, posicao);
    posicao += pedaco.length;
  }
  return juntos;
}

function destinoSeguro(resposta: Response, atual: string, etapa: Etapa): string {
  const location = resposta.headers.get("location");
  if (location === null || location === "" || location.length > MAXIMO_LOCATION || !URL.canParse(location, atual)) {
    throw new FalhaSce("redirecionamento_recusado", etapa, resposta.status);
  }
  const destino = new URL(location, atual);
  destino.hash = "";
  if (!origemConfere(destino.href)) {
    throw new FalhaSce("redirecionamento_recusado", etapa, resposta.status);
  }
  return destino.href;
}

export class ClienteSce {
  cookie: string | null;
  cookieMudou = false;

  limparCookie(): void {
    if (this.cookie !== null) {
      this.cookie = null;
      this.cookieMudou = true;
    }
  }

  viagemEmLeitura: string | null = null;

  private readonly deps: DependenciasDeRede;
  private readonly inicioMs: number;
  private requisicoes = 0;
  private ultimoEnvio: number | null = null;

  constructor(deps: DependenciasDeRede, cookie: string | null, inicioMs: number = deps.relogio()) {
    this.deps = deps;
    this.inicioMs = inicioMs;
    this.cookie = cookie !== null && valorDeCookieValido(cookie) ? cookie : null;
  }

  private tempoRestante(): number {
    return ORCAMENTO_MS - (this.deps.relogio() - this.inicioMs);
  }

  private novoSinal(etapa: Etapa): AbortSignal {
    const restante = this.tempoRestante();
    if (restante <= 0) {
      throw new FalhaSce("tempo_esgotado", etapa);
    }
    const limite = Math.min(this.deps.timeoutMs, restante);
    return this.deps.criarSinal?.(limite) ?? AbortSignal.timeout(limite);
  }

  private informar(info: InfoRequisicao, inicio: number, requisicoesAntes: number): void {
    if (this.requisicoes <= requisicoesAntes) {
      return;
    }
    info.ms = Math.max(0, this.deps.relogio() - inicio);
    info.viagem = this.viagemEmLeitura;
    this.deps.observador?.requisicao(info);
  }

  restante(): number {
    return MAXIMO_REQUISICOES - this.requisicoes;
  }

  totalDeRequisicoes(): number {
    return this.requisicoes;
  }

  private async cadencia(etapa: Etapa): Promise<void> {
    if (this.requisicoes >= MAXIMO_REQUISICOES) {
      throw new FalhaSce("limite_requisicoes", etapa);
    }
    if (this.ultimoEnvio !== null) {
      const espera = INTERVALO_MS - (this.deps.relogio() - this.ultimoEnvio);
      if (espera > 0) {
        await this.deps.pausa(espera);
      }
    }
    if (this.tempoRestante() <= 0) {
      throw new FalhaSce("tempo_esgotado", etapa);
    }
    this.requisicoes += 1;
    this.ultimoEnvio = this.deps.relogio();
  }

  private cabecalhos(): Record<string, string> {
    const base: Record<string, string> = { "User-Agent": USER_AGENT, Accept: "text/html,application/json" };
    if (this.cookie !== null) {
      base["Cookie"] = `${NOME_COOKIE_SESSAO}=${this.cookie}`;
    }
    return base;
  }

  private absorverCookie(resposta: Response, etapa: Etapa): void {
    const sessao = sessaoDosCabecalhos(resposta.headers.getSetCookie());
    if (sessao === false) {
      throw new FalhaSce("login_recusado", etapa, resposta.status);
    }
    if (sessao !== null && sessao !== this.cookie) {
      this.cookie = sessao;
      this.cookieMudou = true;
    }
  }

  private async buscar(
    url: string,
    init: RequestInit,
    sinal: AbortSignal,
    etapa: Etapa,
  ): Promise<Response> {
    if (!origemConfere(url)) {
      throw new FalhaSce("redirecionamento_recusado", etapa);
    }
    await this.cadencia(etapa);
    try {
      return await limitarPeloSinal(this.deps.buscar(url, init), sinal, etapa);
    } catch (erro) {
      if (erro instanceof FalhaSce) {
        throw erro;
      }
      throw new FalhaSce(sinal.aborted ? "tempo_esgotado" : "rede", etapa);
    }
  }

  async obter(caminho: string, etapa: Etapa): Promise<Pagina> {
    const sinal = this.novoSinal(etapa);
    const inicio = this.deps.relogio();
    const antes = this.requisicoes;
    const info: InfoRequisicao = {
      etapa,
      caminho: caminhoSemQuery(caminho),
      status: null,
      ms: 0,
      bytes: null,
      saltos: 0,
      viagem: null,
    };
    let atual = urlDoSce(caminho);
    try {
      for (let saltos = 0; ; saltos += 1) {
        info.saltos = saltos;
        const resposta = await this.buscar(
          atual,
          { method: "GET", redirect: "manual", signal: sinal, headers: this.cabecalhos() },
          sinal,
          etapa,
        );
        info.status = resposta.status;
        this.absorverCookie(resposta, etapa);
        if (REDIRECIONAMENTOS.has(resposta.status)) {
          await resposta.body?.cancel().catch(() => undefined);
          if (saltos >= MAXIMO_SALTOS) {
            throw new FalhaSce("redirecionamento_recusado", etapa, resposta.status);
          }
          atual = destinoSeguro(resposta, atual, etapa);
          continue;
        }
        if (resposta.status !== 200) {
          await resposta.body?.cancel().catch(() => undefined);
          throw new FalhaSce("http_status", etapa, resposta.status);
        }
        const bytes = await lerCorpo(resposta, sinal, etapa, LIMITE_BYTES);
        info.bytes = bytes.length;
        return { bytes, caminho: new URL(atual).pathname };
      }
    } catch (erro) {
      throw erro instanceof FalhaSce ? erro : new FalhaSce("rede", etapa);
    } finally {
      this.informar(info, inicio, antes);
    }
  }

  async enviar(caminho: string, corpo: string, etapa: Etapa): Promise<RespostaDeEnvio> {
    const sinal = this.novoSinal(etapa);
    const inicio = this.deps.relogio();
    const antes = this.requisicoes;
    const info: InfoRequisicao = {
      etapa,
      caminho: caminhoSemQuery(caminho),
      status: null,
      ms: 0,
      bytes: null,
      saltos: 0,
      viagem: null,
    };
    try {
      const resposta = await this.buscar(
        urlDoSce(caminho),
        {
          method: "POST",
          redirect: "manual",
          signal: sinal,
          headers: { ...this.cabecalhos(), "Content-Type": "application/x-www-form-urlencoded" },
          body: corpo,
        },
        sinal,
        etapa,
      );
      info.status = resposta.status;
      this.absorverCookie(resposta, etapa);
      if (resposta.status !== 200) {
        await resposta.body?.cancel().catch(() => undefined);
        throw new FalhaSce(
          REDIRECIONAMENTOS.has(resposta.status) ? "login_recusado" : "http_status",
          etapa,
          resposta.status,
        );
      }
      const bytes = await lerCorpo(resposta, sinal, etapa, LIMITE_RESPOSTA_LOGIN_BYTES);
      info.bytes = bytes.length;
      return { status: resposta.status, texto: new TextDecoder("iso-8859-1").decode(bytes) };
    } finally {
      this.informar(info, inicio, antes);
    }
  }
}

function caminhoSemQuery(caminho: string): string {
  const corte = caminho.search(/[?#]/);
  return (corte === -1 ? caminho : caminho.slice(0, corte)).slice(0, 120);
}

export function eCaminhoDeLogin(caminho: string): boolean {
  return caminho.toLowerCase().startsWith(CAMINHO_LOGIN.toLowerCase().slice(0, -1));
}
