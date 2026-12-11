export interface Trecho {
  valor: string;
  fim: number;
}

export function entre(html: string, de: number, abre: string, fecha: string): Trecho | null {
  const inicio = html.indexOf(abre, de);
  if (inicio === -1) {
    return null;
  }
  const comeco = inicio + abre.length;
  const termino = html.indexOf(fecha, comeco);
  if (termino === -1) {
    return null;
  }
  return { valor: html.slice(comeco, termino), fim: termino + fecha.length };
}

const MAXIMO_VALOR_ATRIBUTO = 512;

export interface Atributo {
  valor: string;
  inicio: number;
  fim: number;
}

function eBranco(caractere: string): boolean {
  return caractere === " " || caractere === "\t" || caractere === "\n" || caractere === "\r" || caractere === "\f";
}

function pularBrancos(html: string, de: number): number {
  let cursor = de;
  while (eBranco(html.charAt(cursor))) {
    cursor += 1;
  }
  return cursor;
}

export function proximoAtributo(html: string, de: number, nome: string): Atributo | null {
  let posicao = de;
  for (;;) {
    const achado = html.indexOf(nome, posicao);
    if (achado === -1) {
      return null;
    }
    posicao = achado + nome.length;
    if (achado === 0 || !eBranco(html.charAt(achado - 1))) {
      continue;
    }
    const igual = pularBrancos(html, posicao);
    if (html.charAt(igual) !== "=") {
      continue;
    }
    const abertura = pularBrancos(html, igual + 1);
    const aspas = html.charAt(abertura);
    if (aspas !== '"' && aspas !== "'") {
      continue;
    }
    const inicioValor = abertura + 1;
    const tamanho = html.slice(inicioValor, inicioValor + MAXIMO_VALOR_ATRIBUTO + 1).indexOf(aspas);
    if (tamanho === -1) {
      continue;
    }
    return { valor: html.slice(inicioValor, inicioValor + tamanho), inicio: achado, fim: inicioValor + tamanho + 1 };
  }
}

export function fimDaTag(html: string, de: number): number | null {
  const fecha = html.indexOf(">", de);
  return fecha === -1 ? null : fecha + 1;
}

export function depoisDaTagComAtributo(html: string, de: number, nome: string, valor: string): number | null {
  let posicao = de;
  for (;;) {
    const atributo = proximoAtributo(html, posicao, nome);
    if (atributo === null) {
      return null;
    }
    posicao = atributo.fim;
    if (atributo.valor === valor) {
      return fimDaTag(html, atributo.fim);
    }
  }
}

export function temTagComAtributo(html: string, nome: string, valor: string): boolean {
  return depoisDaTagComAtributo(html, 0, nome, valor) !== null;
}

export function conteudoDaTag(tagCompleta: string): string {
  return tagCompleta.slice(tagCompleta.indexOf(">") + 1);
}

export function celulas(html: string, de: number, quantidade: number): string[] | null {
  const encontradas: string[] = [];
  let posicao = de;
  while (encontradas.length < quantidade) {
    const abre = html.indexOf("<td", posicao);
    if (abre === -1) {
      return null;
    }
    const fechaTag = html.indexOf(">", abre);
    if (fechaTag === -1) {
      return null;
    }
    const termino = html.indexOf("</td>", fechaTag);
    if (termino === -1) {
      return null;
    }
    encontradas.push(html.slice(fechaTag + 1, termino));
    posicao = termino + 5;
  }
  return encontradas;
}

export function decodificarLatin1(bytes: Uint8Array): string {
  return new TextDecoder("iso-8859-1").decode(bytes);
}
