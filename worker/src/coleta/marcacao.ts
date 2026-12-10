const MAXIMO_TAG = 500;

export function dividirPorTag(
  texto: string,
  inicio: RegExp,
  aceita: (tag: string) => boolean,
): string[] {
  const partes: string[] = [];
  let corte = 0;
  let fechamento = -1;
  inicio.lastIndex = 0;
  for (let achado = inicio.exec(texto); achado !== null; achado = inicio.exec(texto)) {
    if (fechamento < achado.index) {
      fechamento = texto.indexOf(">", achado.index);
      if (fechamento === -1) {
        break;
      }
    }
    if (fechamento - achado.index > MAXIMO_TAG || !aceita(texto.slice(achado.index, fechamento + 1))) {
      continue;
    }
    partes.push(texto.slice(corte, achado.index));
    corte = fechamento + 1;
    inicio.lastIndex = corte;
  }
  partes.push(texto.slice(corte));
  return partes;
}
