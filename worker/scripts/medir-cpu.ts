import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { comporAgora } from "../src/coleta/composicao.ts";
import { montarCorpo, poroesEmJson, producaoEmJson } from "../src/coleta/consolidacao.ts";
import type { LinhaViagem } from "../src/coleta/estado.ts";
import { decodificarLatin1 } from "../src/coleta/html.ts";
import { analisarPainel } from "../src/coleta/parserPainel.ts";
import { analisarPlanejamento, cargaPredominante } from "../src/coleta/parserPlanejamento.ts";
import { analisarTernos } from "../src/coleta/parserTernos.ts";
import { formatarData } from "../src/http.ts";
import { ITERACOES_PBKDF2 } from "../src/constantes.ts";
import { derivarHash } from "../src/senha.ts";

const AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "amostras", "sce");
const REPETICOES = 500;
const LIMITE_MS = 10;
const META_MS = 5;
const AGORA = new Date("2026-12-10T21:00:00-03:00");

interface Medicao {
  etapa: string;
  mediaMs: number;
}

function amostra(nome: string): Buffer {
  return readFileSync(join(AMOSTRAS, nome));
}

async function medir(etapa: string, repeticoes: number, tarefa: () => void | Promise<void>): Promise<Medicao> {
  await tarefa();
  const inicio = process.cpuUsage();
  for (let indice = 0; indice < repeticoes; indice += 1) {
    await tarefa();
  }
  const gasto = process.cpuUsage(inicio);
  return { etapa, mediaMs: (gasto.user + gasto.system) / 1000 / repeticoes };
}

function formatar(medicao: Medicao): string {
  let veredito = "NAO CABE";
  if (medicao.mediaMs <= META_MS) {
    veredito = "cabe (meta)";
  } else if (medicao.mediaMs <= LIMITE_MS) {
    veredito = "cabe";
  }
  return `${medicao.etapa.padEnd(52)} ${medicao.mediaMs.toFixed(2).padStart(7)} ms   ${veredito}`;
}

const DETALHES_POR_EXECUCAO = 4;

async function principal(): Promise<void> {
  const painel = amostra("painel-abertos.html");
  const planejamento = amostra("planejamento-volume.html");
  const ternos = amostra("ternos-volume.html");
  const cartoes = analisarPainel(decodificarLatin1(painel), "menuEmAnd", "painel");
  const poroes = analisarPlanejamento(decodificarLatin1(planejamento));
  const producao = analisarTernos(decodificarLatin1(ternos), AGORA);
  const poroesJson = poroesEmJson(poroes);
  const producaoJson = producaoEmJson(producao);
  const carga = cargaPredominante(poroes);
  const linhas: LinhaViagem[] = cartoes.map((cartao) => ({
    viagem: cartao.viagem,
    nome_sce: cartao.nomeSce,
    navio: cartao.navio,
    tipo: cartao.tipo,
    operador: cartao.operador,
    berco: cartao.berco,
    terminal: cartao.terminal,
    inicio: cartao.inicio,
    ultima_requisicao: cartao.ultimaRequisicao,
    etiqueta: cartao.etiqueta,
    carga_porao: carga,
    prev_un: cartao.previsto.unidades,
    prev_kg: cartao.previsto.kg,
    real_un: cartao.realizado.unidades,
    real_kg: cartao.realizado.kg,
    saldo_un: cartao.saldo.unidades,
    saldo_kg: cartao.saldo.kg,
    estado: "aberta",
    detalhe_lido_em: AGORA.getTime(),
    poroes: poroesJson,
    producao: producaoJson,
  }));
  const medicoes: Medicao[] = [];
  const sal = new TextEncoder().encode("0123456789abcdef");
  medicoes.push(
    await medir(`login do usuario (PBKDF2 ${String(ITERACOES_PBKDF2)} iteracoes)`, REPETICOES, async () => {
      await derivarHash("senha-de-medicao-123", sal, ITERACOES_PBKDF2);
    }),
  );
  medicoes.push(
    await medir("painel: hash com corpo igual (nao le)", REPETICOES, () => {
      createHash("sha256").update(painel).digest("hex");
    }),
  );
  medicoes.push(
    await medir("painel: hash + leitura dos cartoes", REPETICOES, () => {
      createHash("sha256").update(painel).digest("hex");
      analisarPainel(decodificarLatin1(painel), "menuEmAnd", "painel");
    }),
  );
  medicoes.push(
    await medir("detalhe: planejamento", REPETICOES, () => {
      analisarPlanejamento(decodificarLatin1(planejamento));
    }),
  );
  medicoes.push(
    await medir("detalhe: ternos", REPETICOES, () => {
      analisarTernos(decodificarLatin1(ternos), AGORA);
    }),
  );
  let corpo = "";
  medicoes.push(
    await medir("consolidacao do corpo", REPETICOES, () => {
      corpo = montarCorpo(linhas, formatarData);
    }),
  );
  medicoes.push(
    await medir("resposta de /api/agora (composicao)", REPETICOES, () => {
      comporAgora(corpo, AGORA.getTime(), AGORA.getTime() + 60000, "ok", { motivo: null, falhasSeguidas: 0, intervaloColetaS: 60 });
    }),
  );
  medicoes.push(
    await medir("execucao completa no pior caso (leitura + 4 detalhes + corpo)", REPETICOES, () => {
      createHash("sha256").update(painel).digest("hex");
      analisarPainel(decodificarLatin1(painel), "menuEmAnd", "painel");
      for (let detalhe = 0; detalhe < DETALHES_POR_EXECUCAO; detalhe += 1) {
        analisarPlanejamento(decodificarLatin1(planejamento));
        analisarTernos(decodificarLatin1(ternos), AGORA);
      }
      montarCorpo(linhas, formatarData);
    }),
  );
  console.log(`CPU medida em Node com process.cpuUsage, ${String(REPETICOES)} repeticoes por etapa (nao e a CPU de producao)`);
  console.log(`operacoes na amostra: ${String(linhas.length)}, corpo consolidado: ${String(Buffer.byteLength(corpo))} bytes`);
  for (const medicao of medicoes) {
    console.log(formatar(medicao));
  }
}

await principal();
