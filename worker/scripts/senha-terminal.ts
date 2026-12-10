export function lerSenhaOculta(rotulo: string): Promise<string> {
  const entrada = process.stdin;
  if (!entrada.isTTY) {
    return Promise.reject(new Error("A senha só pode ser digitada em um terminal interativo."));
  }
  return new Promise((resolver, rejeitar) => {
    let digitado = "";
    process.stdout.write(rotulo);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding("utf8");
    const encerrar = (): void => {
      entrada.setRawMode(false);
      entrada.pause();
      entrada.removeListener("data", aoReceber);
      process.stdout.write("\n");
    };
    const aoReceber = (trecho: string): void => {
      for (const caractere of trecho) {
        if (caractere === "\r" || caractere === "\n") {
          encerrar();
          resolver(digitado);
          return;
        }
        if (caractere === "\u0003") {
          encerrar();
          rejeitar(new Error("Cancelado."));
          return;
        }
        if (caractere === "\u007f" || caractere === "\b") {
          digitado = Array.from(digitado).slice(0, -1).join("");
        } else {
          digitado += caractere;
        }
      }
    };
    entrada.on("data", aoReceber);
  });
}
