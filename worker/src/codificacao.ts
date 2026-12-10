export function paraBase64(bytes: Uint8Array): string {
  let binario = "";
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario);
}

export function deBase64(texto: string): Uint8Array<ArrayBuffer> | null {
  if (texto.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(texto)) {
    return null;
  }
  try {
    const binario = atob(texto);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) {
      bytes[i] = binario.charCodeAt(i);
    }
    return paraBase64(bytes) === texto ? bytes : null;
  } catch {
    return null;
  }
}

export function paraBase64Url(bytes: Uint8Array): string {
  return paraBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function deBase64Url(texto: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(texto) || texto.length % 4 === 1) {
    return null;
  }
  const padrao = texto.replaceAll("-", "+").replaceAll("_", "/");
  const bytes = deBase64(padrao + "=".repeat((4 - (padrao.length % 4)) % 4));
  return bytes !== null && paraBase64Url(bytes) === texto ? bytes : null;
}

export function textoParaBytes(texto: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(texto);
}
