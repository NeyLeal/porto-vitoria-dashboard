import { nomeDeErro, registrarFalha, registrarFonte } from "../registro.ts";
import { montarCorpo } from "./consolidacao.ts";
import type { AnteriorDaFonte, DestinoDaColeta, FonteGuardada } from "./estado.ts";
import { FONTES, TIMEOUT_MS, baixar, decodificar } from "./fontes.ts";
import type { DefinicaoFonte, DependenciasDeRede } from "./fontes.ts";
import { paraIso } from "./tempo.ts";
import { FalhaFonte } from "./tipos.ts";
import type { DadoDeFonte, DadosFontes, FonteId, StatusFonte, StatusPorFonte } from "./tipos.ts";
import { cabeNoLimite } from "./validacao.ts";

export interface DependenciasDaColeta extends DependenciasDeRede {
  agora: () => Date;
  fontes: readonly DefinicaoFonte[];
}

interface Leitura {
  status: StatusFonte;
  hash: string | null;
  resultado: "ok" | "layout_mudou" | null;
  dados: DadoDeFonte | null;
}

const STATUS_INICIAL: StatusPorFonte = {
  atracados: "falhou",
  barra: "falhou",
  esperados: "falhou",
  lineup: "falhou",
  bercos_agora: "falhou",
  bercos_agenda: "falhou",
};

export function dependenciasPadrao(): DependenciasDaColeta {
  return {
    buscar: (url, init) => fetch(url, init),
    pausa: (milissegundos) =>
      new Promise<void>((resolver) => {
        setTimeout(resolver, milissegundos);
      }),
    timeoutMs: TIMEOUT_MS,
    agora: () => new Date(),
    fontes: FONTES,
  };
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const resumo = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(resumo), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function statusConhecido(valor: string | undefined): StatusFonte {
  return valor === "ok" || valor === "layout_mudou" ? valor : "falhou";
}

async function lerFonte(
  fonte: DefinicaoFonte,
  anterior: AnteriorDaFonte | null,
  agora: Date,
  deps: DependenciasDaColeta,
  inicio: number,
): Promise<Leitura> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await baixar(fonte.url(agora), deps);
  } catch (erro) {
    const falha = erro instanceof FalhaFonte ? erro : new FalhaFonte("rede");
    registrarFalha(fonte.id, falha, Date.now() - inicio);
    return { status: "falhou", hash: null, resultado: null, dados: null };
  }
  const hash = await sha256(bytes);
  if (anterior?.hash === hash && (anterior.resultado === "ok" || anterior.resultado === "layout_mudou")) {
    return { status: anterior.resultado, hash, resultado: anterior.resultado, dados: null };
  }
  try {
    const dados = fonte.interpretar(decodificar(bytes, fonte.codificacao));
    return { status: "ok", hash, resultado: "ok", dados };
  } catch (erro) {
    registrarFalha(
      fonte.id,
      new FalhaFonte("layout_mudou", 0, null, nomeDeErro(erro)),
      Date.now() - inicio,
    );
    return { status: "layout_mudou", hash, resultado: "layout_mudou", dados: null };
  }
}

function formaValida(id: string, valor: unknown): boolean {
  if (id === "atracados" || id === "barra" || id === "esperados") {
    const navios = (valor as { navios?: unknown } | null)?.navios;
    return typeof valor === "object" && valor !== null && Array.isArray(navios);
  }
  return Array.isArray(valor);
}

function dadosGuardados(linhas: FonteGuardada[]): DadosFontes {
  const dados: Record<string, unknown> = {};
  for (const linha of linhas) {
    if (linha.dados === null) {
      continue;
    }
    try {
      const valor: unknown = JSON.parse(linha.dados);
      if (formaValida(linha.id, valor)) {
        dados[linha.id] = valor;
      }
    } catch {
      continue;
    }
  }
  return dados;
}

function statusGuardados(linhas: FonteGuardada[]): StatusPorFonte {
  const status: StatusPorFonte = { ...STATUS_INICIAL };
  for (const linha of linhas) {
    if (linha.id in status) {
      status[linha.id as FonteId] = statusConhecido(linha.status);
    }
  }
  return status;
}

function temDados(dados: DadosFontes): boolean {
  return Object.keys(dados).length > 0;
}

interface Consolidacao {
  leitura: Leitura;
  corpo: string | null;
}

async function consolidar(
  destino: DestinoDaColeta,
  fonte: DefinicaoFonte,
  leitura: Leitura,
  agora: Date,
): Promise<Consolidacao> {
  const guardadas = await destino.fontesGuardadas();
  const statusAnterior = statusGuardados(guardadas);
  const dadosAnteriores = dadosGuardados(guardadas);
  const novosDados: DadosFontes =
    leitura.dados === null ? dadosAnteriores : { ...dadosAnteriores, [fonte.id]: leitura.dados };
  let corpo: string | null = montarCorpo(novosDados, { ...statusAnterior, [fonte.id]: leitura.status }, agora);
  let final = leitura;
  if (!cabeNoLimite(corpo)) {
    final = { status: "layout_mudou", hash: leitura.hash, resultado: "layout_mudou", dados: null };
    corpo = montarCorpo(dadosAnteriores, { ...statusAnterior, [fonte.id]: "layout_mudou" }, agora);
  }
  if (!temDados(dadosAnteriores) && final.dados === null) {
    corpo = null;
  }
  return { leitura: final, corpo };
}

export async function executarColeta(
  destino: DestinoDaColeta,
  deps: DependenciasDaColeta = dependenciasPadrao(),
): Promise<void> {
  const inicio = Date.now();
  if (deps.fontes.length === 0) {
    return;
  }
  const { fonteId, anterior } = await destino.iniciarColeta(deps.fontes.map((item) => item.id));
  const fonte = deps.fontes.find((item) => item.id === fonteId);
  if (fonte === undefined) {
    return;
  }
  const agora = deps.agora();
  let leitura = await lerFonte(fonte, anterior, agora, deps, inicio);
  let corpo: string | null = null;
  try {
    if (leitura.dados !== null || leitura.status !== statusConhecido(anterior?.status)) {
      ({ leitura, corpo } = await consolidar(destino, fonte, leitura, agora));
    }
  } catch (erro) {
    registrarFalha(fonte.id, new FalhaFonte("layout_mudou", 0, null, nomeDeErro(erro)), Date.now() - inicio);
    leitura = { status: "falhou", hash: null, resultado: null, dados: null };
    corpo = null;
  }
  await destino.gravarColeta({
    fonteId: fonte.id,
    status: leitura.status,
    hash: leitura.hash,
    resultado: leitura.resultado,
    dados: leitura.dados === null ? null : JSON.stringify(leitura.dados),
    corpo,
    agoraIso: paraIso(agora),
    leuFonte: leitura.status === "ok",
    avancar: false,
  });
  registrarFonte(fonte.id, leitura.status, Date.now() - inicio);
}
