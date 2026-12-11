import type { LinhaViagem } from "./estado.ts";
import { eDataComTurno } from "./tempo.ts";

export type Situacao = "em_operacao" | "aguardando" | "encerrada";

const ETIQUETAS_GENERICAS = new Set(["P.SID", "CONT", "VEIC"]);

function numero(valor: number | null): string {
  return valor === null ? "null" : String(valor);
}

function texto(valor: string | null): string {
  return valor === null ? "null" : JSON.stringify(valor);
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function situacaoDe(linha: LinhaViagem): Situacao {
  if (linha.estado === "encerrada") {
    return "encerrada";
  }
  return linha.real_un === 0 && linha.real_kg === 0 ? "aguardando" : "em_operacao";
}

export function progressoDe(linha: LinhaViagem): number {
  if (linha.prev_kg !== null && linha.prev_kg > 0 && linha.real_kg !== null) {
    return arredondar((linha.real_kg / linha.prev_kg) * 100);
  }
  if (linha.prev_un !== null && linha.prev_un > 0 && linha.real_un !== null) {
    return arredondar((linha.real_un / linha.prev_un) * 100);
  }
  return 0;
}

export function produtoDe(linha: LinhaViagem): string | null {
  const requisicao = linha.ultima_requisicao;
  if (requisicao !== null && !eDataComTurno(requisicao)) {
    return requisicao;
  }
  if (linha.etiqueta !== null && !ETIQUETAS_GENERICAS.has(linha.etiqueta.toUpperCase())) {
    return linha.etiqueta;
  }
  return linha.carga_porao;
}

interface Item {
  linha: LinhaViagem;
  situacao: Situacao;
  progresso: number;
}

const ORDEM_SITUACAO: Record<Situacao, number> = { em_operacao: 0, aguardando: 1, encerrada: 2 };

function comparar(a: Item, b: Item): number {
  const grupo = ORDEM_SITUACAO[a.situacao] - ORDEM_SITUACAO[b.situacao];
  if (grupo !== 0) {
    return grupo;
  }
  if (a.situacao === "em_operacao" && a.progresso !== b.progresso) {
    return a.progresso - b.progresso;
  }
  if (a.situacao === "aguardando") {
    const inicioA = a.linha.inicio ?? "9999-99-99";
    const inicioB = b.linha.inicio ?? "9999-99-99";
    if (inicioA !== inicioB) {
      return inicioA < inicioB ? -1 : 1;
    }
  }
  return Number(a.linha.viagem) - Number(b.linha.viagem);
}

function quantidade(unidades: number | null, kg: number | null): string {
  return `{"unidades":${numero(unidades)},"kg":${numero(kg)}}`;
}

function operacao(item: Item, instante: (milissegundos: number) => string): string {
  const { linha, situacao, progresso } = item;
  const detalhe = linha.detalhe_lido_em === null ? "null" : JSON.stringify(instante(linha.detalhe_lido_em));
  const requisicao =
    linha.ultima_requisicao !== null && eDataComTurno(linha.ultima_requisicao) ? linha.ultima_requisicao : null;
  return [
    `{"viagem":${JSON.stringify(linha.viagem)}`,
    `"navio":${JSON.stringify(linha.navio)}`,
    `"nome_sce":${JSON.stringify(linha.nome_sce)}`,
    `"tipo":${JSON.stringify(linha.tipo)}`,
    `"produto":${texto(produtoDe(linha))}`,
    `"operador":${texto(linha.operador)}`,
    `"berco":${texto(linha.berco)}`,
    `"terminal":${texto(linha.terminal)}`,
    `"inicio":${texto(linha.inicio)}`,
    `"situacao":${JSON.stringify(situacao)}`,
    `"encerrada":${situacao === "encerrada" ? "true" : "false"}`,
    `"detalhe_lido_em":${detalhe}`,
    `"ultima_requisicao":${texto(requisicao)}`,
    `"previsto":${quantidade(linha.prev_un, linha.prev_kg)}`,
    `"realizado":${quantidade(linha.real_un, linha.real_kg)}`,
    `"saldo":${quantidade(linha.saldo_un, linha.saldo_kg)}`,
    `"progresso_pct":${String(progresso)}`,
    `"poroes":${linha.poroes}`,
    `"producao":${linha.producao}}`,
  ].join(",");
}

export function montarCorpo(linhas: readonly LinhaViagem[], instante: (milissegundos: number) => string): string {
  const itens: Item[] = linhas
    .map((linha) => ({ linha, situacao: situacaoDe(linha), progresso: progressoDe(linha) }))
    .sort(comparar);
  const contagem = { em_operacao: 0, aguardando: 0, encerrada: 0 };
  for (const item of itens) {
    contagem[item.situacao] += 1;
  }
  const resumo = `{"em_operacao":${String(contagem.em_operacao)},"aguardando":${String(contagem.aguardando)},"encerradas":${String(contagem.encerrada)}}`;
  return `"resumo":${resumo},"operacoes":[${itens.map((item) => operacao(item, instante)).join(",")}]}`;
}

export function poroesEmJson(
  poroes: readonly {
    porao: string;
    portoDestino: string | null;
    carga: string | null;
    planejadoKg: number | null;
    conferidoKg: number | null;
    saldoKg: number | null;
  }[],
): string {
  return `[${poroes
    .map(
      (porao) =>
        `{"porao":${JSON.stringify(porao.porao)},"porto_destino":${texto(porao.portoDestino)},"carga":${texto(porao.carga)},"planejado_kg":${numero(porao.planejadoKg)},"conferido_kg":${numero(porao.conferidoKg)},"saldo_kg":${numero(porao.saldoKg)}}`,
    )
    .join(",")}]`;
}

export function producaoEmJson(
  linhas: readonly { data: string; periodo: string; porao: string; unidades: number | null; kg: number | null }[],
): string {
  return `[${linhas
    .map(
      (linha) =>
        `{"data":${JSON.stringify(linha.data)},"periodo":${JSON.stringify(linha.periodo)},"porao":${JSON.stringify(linha.porao)},"unidades":${numero(linha.unidades)},"kg":${numero(linha.kg)}}`,
    )
    .join(",")}]`;
}
