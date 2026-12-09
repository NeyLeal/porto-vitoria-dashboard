import { ehAborto, ErroDados } from './erros';
import { LIMITE_BYTES } from './limites';

export function urlArquivo(base: string, caminho: string): string {
  const baseUrl = new URL(base);
  const destino = new URL(caminho, baseUrl);
  if (destino.origin !== baseUrl.origin || !destino.pathname.startsWith(baseUrl.pathname)) {
    throw new ErroDados('esquema', 'Caminho de dados fora da origem configurada.');
  }
  return destino.href;
}

export async function buscarJson(url: string, sinal: AbortSignal): Promise<unknown> {
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: sinal,
    });
  } catch (erro) {
    if (ehAborto(erro)) {
      throw erro;
    }
    throw new ErroDados('rede', 'Não foi possível conectar à fonte dos dados.');
  }
  if (!resposta.ok) {
    throw new ErroDados('http', `A fonte dos dados respondeu com erro HTTP ${resposta.status}.`);
  }
  const declarado = Number(resposta.headers.get('content-length'));
  if (Number.isFinite(declarado) && declarado > LIMITE_BYTES) {
    throw new ErroDados('tamanho', 'A resposta da fonte dos dados é grande demais.');
  }
  const conteudo = await resposta.text();
  if (conteudo.length > LIMITE_BYTES) {
    throw new ErroDados('tamanho', 'A resposta da fonte dos dados é grande demais.');
  }
  try {
    return JSON.parse(conteudo) as unknown;
  } catch {
    throw new ErroDados('json', 'A fonte dos dados devolveu um JSON inválido.');
  }
}
