export function montarCsp(origemDados: string | null): string {
  const conexao = ["'self'"];
  if (origemDados !== null) {
    conexao.push(origemDados);
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `connect-src ${conexao.join(' ')}`,
    "img-src 'self' data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}
