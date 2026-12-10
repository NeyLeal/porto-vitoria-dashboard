import { decimalFinito, ouNulo, terminalPorCais } from "./texto.ts";
import { dataServidorParaIso } from "./tempo.ts";
import { LayoutMudou } from "./tipos.ts";
import type { Berco, EventoAgenda } from "./tipos.ts";

type Objeto = Record<string, unknown>;

const CASAS_POSICAO = 1e6;

function eObjeto(valor: unknown): valor is Objeto {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function campo(objeto: Objeto, chave: string): unknown {
  return Object.hasOwn(objeto, chave) ? objeto[chave] : undefined;
}

export function carregarJson(conteudo: string): Objeto {
  let dados: unknown;
  try {
    dados = JSON.parse(conteudo);
  } catch {
    throw new LayoutMudou("JSON inválido");
  }
  if (!eObjeto(dados)) {
    throw new LayoutMudou("raiz do JSON não é um objeto");
  }
  return dados;
}

function lista(dados: Objeto, chave: string): Objeto[] {
  const valor = campo(dados, chave);
  if (!Array.isArray(valor) || !valor.every(eObjeto)) {
    throw new LayoutMudou(`chave ${chave} ausente ou inválida`);
  }
  return valor;
}

function texto(valor: unknown): string | null {
  if (typeof valor === "string") {
    return ouNulo(valor);
  }
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? ouNulo(String(valor)) : null;
  }
  if (typeof valor === "boolean") {
    return ouNulo(valor ? "True" : "False");
  }
  return null;
}

function rotulo(valor: unknown): string {
  return typeof valor === "string" || typeof valor === "number" || typeof valor === "boolean"
    ? String(valor)
    : "-";
}

function statusDoBerco(item: Objeto): string {
  const status = (texto(campo(item, "status")) ?? "").toUpperCase();
  if (status.startsWith("DISPON")) {
    return "disponivel";
  }
  if (status.startsWith("ATRAC")) {
    return "atracado";
  }
  if (status.startsWith("MANUT")) {
    return "manutencao";
  }
  if (status.startsWith("INDISP")) {
    return "indisponivel";
  }
  throw new LayoutMudou("status de berço desconhecido");
}

function arredondar(valor: number): number {
  return Math.round(valor * CASAS_POSICAO) / CASAS_POSICAO;
}

function posicoes(pontos: Objeto[]): Map<string, { x: number; y: number }> {
  const agrupados = new Map<string, { soma: [number, number]; total: number }>();
  for (const ponto of pontos) {
    const latitude = decimalFinito(campo(ponto, "latitude"));
    const longitude = decimalFinito(campo(ponto, "longitude"));
    if (latitude === null || longitude === null) {
      continue;
    }
    const chave = `${rotulo(campo(ponto, "cd_porto"))}|${rotulo(campo(ponto, "cd_berco"))}`;
    const grupo = agrupados.get(chave) ?? { soma: [0, 0], total: 0 };
    grupo.soma[0] += latitude;
    grupo.soma[1] += longitude;
    grupo.total += 1;
    agrupados.set(chave, grupo);
  }
  const resultado = new Map<string, { x: number; y: number }>();
  for (const [chave, { soma, total }] of agrupados) {
    resultado.set(chave, { x: arredondar(soma[1] / total), y: arredondar(soma[0] / total) });
  }
  return resultado;
}

function comparar(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

export function interpretarBercosAgora(conteudo: string): Berco[] {
  const dados = carregarJson(conteudo);
  const itens = lista(dados, "bercos");
  const posicao = Object.hasOwn(dados, "pontos")
    ? posicoes(lista(dados, "pontos"))
    : new Map<string, { x: number; y: number }>();
  const bercos: Berco[] = [];
  for (const item of itens) {
    const codigo = texto(campo(item, "cd_berco"));
    const nome = texto(campo(item, "ds_berco"));
    if (codigo === null || nome === null) {
      throw new LayoutMudou("berço sem código ou nome");
    }
    const status = statusDoBerco(item);
    const ponto = posicao.get(`${rotulo(campo(item, "cd_porto"))}|${codigo}`);
    bercos.push({
      codigo,
      nome,
      porto: texto(campo(item, "cd_porto")),
      terminal: terminalPorCais(nome),
      status,
      navio: texto(campo(item, "nm_navio")),
      atracacao: texto(campo(item, "atracacao")),
      carga_sentido: texto(campo(item, "carga_sentido")),
      inicio: dataServidorParaIso(
        texto(
          campo(item, status === "atracado" ? "dt_inicio_atracacao" : "dt_inicio_indisponibilidade"),
        ),
      ),
      fim: dataServidorParaIso(texto(campo(item, "dt_fim_indisponibilidade"))),
      motivo: texto(campo(item, "ds_motivo_ativo")),
      observacao: texto(campo(item, "ds_observacao_ativa")),
      x: ponto?.x ?? null,
      y: ponto?.y ?? null,
    });
  }
  return bercos.sort((a, b) => comparar(a.codigo, b.codigo));
}

function tipoDoEvento(item: Objeto): string {
  const tipo = (texto(campo(item, "tipo")) ?? "").toUpperCase();
  if (tipo.startsWith("ATRAC")) {
    return "atracacao";
  }
  if (tipo.startsWith("MANUT")) {
    return "manutencao";
  }
  if (tipo.startsWith("INDISP")) {
    return "indisponivel";
  }
  throw new LayoutMudou("tipo de evento desconhecido");
}

export function interpretarAgenda(conteudo: string): EventoAgenda[] {
  const dados = carregarJson(conteudo);
  lista(dados, "bercos");
  const eventos: EventoAgenda[] = [];
  for (const item of lista(dados, "eventos")) {
    const codigo = texto(campo(item, "cd_berco"));
    const inicio = dataServidorParaIso(texto(campo(item, "dt_inicio")));
    if (codigo === null || inicio === null) {
      throw new LayoutMudou("evento sem berço ou início");
    }
    eventos.push({
      berco: codigo,
      inicio,
      fim: dataServidorParaIso(texto(campo(item, "dt_fim_exibicao")) ?? texto(campo(item, "dt_fim"))),
      tipo: tipoDoEvento(item),
      descricao: texto(campo(item, "descricao")),
    });
  }
  return eventos.sort(
    (a, b) =>
      comparar(a.berco, b.berco) ||
      comparar(a.inicio, b.inicio) ||
      comparar(a.descricao ?? "", b.descricao ?? ""),
  );
}
