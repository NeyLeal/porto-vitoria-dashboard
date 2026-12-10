export function registrarFonte(fonte: string, status: string, milissegundos: number): void {
  console.log(JSON.stringify({ fonte, status, ms: milissegundos }));
}
