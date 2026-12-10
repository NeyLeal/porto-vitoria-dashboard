import { interpretarAgenda, interpretarBercosAgora } from "./parserJson.ts";
import { interpretarLineup } from "./parserLineup.ts";
import { interpretarPcn } from "./parserPcn.ts";
import { dataDoDia } from "./tempo.ts";
import { FonteIndisponivel, LayoutMudou } from "./tipos.ts";
import type { DadoDeFonte, FonteId } from "./tipos.ts";
import { validarAgenda, validarBercos, validarLineup, validarPaginaPcn } from "./validacao.ts";

export const BASE = "https://service.vports.com.br/online";
export const USER_AGENT =
  "porto-vitoria-dashboard-worker/1.0 (+https://github.com/NeyLeal/porto-vitoria-dashboard)";
export const LIMITE_BYTES = 8 * 1024 * 1024;
export const LIMITE_PARSE_BYTES =2 * 1024 * 1024;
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
    interpretar: (conteudo) => validarLineup(interpretarLineup(conteudo)),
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

function aoCancelar(sinal: AbortSignal): Promise<never> {
  return new Promise<never>((_, rejeitar) => {
    const cancelar = (): void => {
      rejeitar(new FonteIndisponivel("tempo esgotado"));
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
    throw new FonteIndisponivel("conteúdo grande demais");
  }
  if (resposta.body === null) {
    throw new FonteIndisponivel("resposta vazia");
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
        throw new FonteIndisponivel("conteúdo grande demais");
      }
      pedacos.push(value);
    }
  } catch (erro) {
    await leitor.cancel().catch(() => undefined);
    throw erro;
  }
  if (total === 0) {
    throw new FonteIndisponivel("resposta vazia");
  }
  const juntos = new Uint8Array(total);
  let posicao = 0;
  for (const pedaco of pedacos) {
    juntos.set(pedaco, posicao);
    posicao += pedaco.length;
  }
  return juntos;
}

async function baixarUmaVez(url: string, deps: DependenciasDeRede): Promise<Uint8Array<ArrayBuffer>> {
  const sinal = AbortSignal.timeout(deps.timeoutMs);
  const resposta = await limitarPeloSinal(
    deps.buscar(url, {
      method: "GET",
      redirect: "manual",
      signal: sinal,
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json" },
    }),
    sinal,
  );
  if (resposta.status !== 200) {
    await resposta.body?.cancel();
    throw new FonteIndisponivel("resposta sem sucesso");
  }
  return lerCorpo(resposta, sinal);
}

export async function baixar(url: string, deps: DependenciasDeRede): Promise<Uint8Array<ArrayBuffer>> {
  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa += 1) {
    try {
      return await baixarUmaVez(url, deps);
    } catch {
      if (tentativa < TENTATIVAS) {
        await deps.pausa(PAUSA_ENTRE_TENTATIVAS_MS);
      }
    }
  }
  throw new FonteIndisponivel("fonte indisponível");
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
