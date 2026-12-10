export function normalizarUsuario(texto: string): string {
  return texto.trim().normalize("NFKC").toLowerCase().trim();
}

export function contarCaracteres(texto: string): number {
  return Array.from(texto).length;
}

export function truncar(texto: string, maximo: number): string {
  return Array.from(texto).slice(0, maximo).join("");
}

export function removerControles(texto: string): string {
  return texto.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "");
}
