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
