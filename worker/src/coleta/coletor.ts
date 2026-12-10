import { registrarFonte } from "../registro.ts";
import { montarCorpo } from "./consolidacao.ts";
import type { DestinoDaColeta, LinhaFonte } from "./estado.ts";
import { FONTES, TIMEOUT_MS, baixar, decodificar } from "./fontes.ts";
import type { DefinicaoFonte, DependenciasDeRede } from "./fontes.ts";
import { paraIso } from "./tempo.ts";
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
  anterior: LinhaFonte | undefined,
  agora: Date,
  deps: DependenciasDaColeta,
): Promise<Leitura> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await baixar(fonte.url(agora), deps);
  } catch {
    return { status: "falhou", hash: null, resultado: null, dados: null };
  }
  const hash = await sha256(bytes);
  if (anterior?.hash === hash && (anterior.resultado === "ok" || anterior.resultado === "layout_mudou")) {
    return { status: anterior.resultado, hash, resultado: anterior.resultado, dados: null };
  }
  try {
    const dados = fonte.interpretar(decodificar(bytes, fonte.codificacao));
    return { status: "ok", hash, resultado: "ok", dados };
  } catch {
    return { status: "layout_mudou", hash, resultado: "layout_mudou", dados: null };
  }
}

function dadosGuardados(linhas: LinhaFonte[]): DadosFontes {
  const dados: Record<string, unknown> = {};
  for (const linha of linhas) {
    if (linha.dados !== null) {
      dados[linha.id] = JSON.parse(linha.dados);
    }
  }
  return dados;
}

function statusGuardados(linhas: LinhaFonte[]): StatusPorFonte {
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

export async function executarColeta(
  destino: DestinoDaColeta,
  deps: DependenciasDaColeta = dependenciasPadrao(),
): Promise<void> {
  const inicio = Date.now();
  const estado = await destino.estadoColeta();
  const fonte = deps.fontes[estado.ponteiro % deps.fontes.length];
  if (fonte === undefined) {
    return;
  }
  const agora = deps.agora();
  const anterior = estado.fontes.find((linha) => linha.id === fonte.id);
  let leitura = await lerFonte(fonte, anterior, agora, deps);
  const dadosAnteriores = dadosGuardados(estado.fontes);
  const statusAnterior = statusGuardados(estado.fontes);
  let corpo: string | null = null;
  if (leitura.dados !== null || leitura.status !== statusAnterior[fonte.id]) {
    const novosDados: DadosFontes =
      leitura.dados === null ? dadosAnteriores : { ...dadosAnteriores, [fonte.id]: leitura.dados };
    corpo = montarCorpo(novosDados, { ...statusAnterior, [fonte.id]: leitura.status }, agora);
    if (!cabeNoLimite(corpo)) {
      leitura = { status: "layout_mudou", hash: leitura.hash, resultado: "layout_mudou", dados: null };
      corpo = montarCorpo(dadosAnteriores, { ...statusAnterior, [fonte.id]: "layout_mudou" }, agora);
    }
    if (!temDados(dadosAnteriores) && leitura.dados === null) {
      corpo = null;
    }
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
  });
  registrarFonte(fonte.id, leitura.status, Date.now() - inicio);
}
