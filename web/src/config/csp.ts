import { ORIGEM_API_GITHUB, ORIGEM_RAW_GITHUB } from './dadosUrl.ts';

export function montarCsp(origemDados: string | null): string {
  const conexao = ["'self'"];
  if (origemDados !== null) {
    conexao.push(origemDados);
    if (origemDados === ORIGEM_RAW_GITHUB) {
      conexao.push(ORIGEM_API_GITHUB);
    }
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
