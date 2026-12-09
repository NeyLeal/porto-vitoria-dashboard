export const URL_PADRAO_PRODUCAO =
  'https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/main/dados/';
export const URL_PADRAO_DEV = '/dados/';
export const ORIGEM_RAW_GITHUB = 'https://raw.githubusercontent.com';
export const ORIGEM_API_GITHUB = 'https://api.github.com';

export interface ResolucaoDadosUrl {
  url: string;
  origem: string | null;
}

export class ErroConfiguracao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroConfiguracao';
  }
}

const RELATIVA_DEV = /^\/(?!\/)[A-Za-z0-9_\-./]*$/;
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1']);

function comBarraFinal(valor: string): string {
  return valor.endsWith('/') ? valor : `${valor}/`;
}

export function resolverDadosUrl(
  valor: string | undefined,
  producao: boolean,
): ResolucaoDadosUrl {
  const bruto = (valor ?? '').trim();
  if (bruto === '') {
    return producao
      ? { url: URL_PADRAO_PRODUCAO, origem: new URL(URL_PADRAO_PRODUCAO).origin }
      : { url: URL_PADRAO_DEV, origem: null };
  }
  if (!producao && RELATIVA_DEV.test(bruto) && !bruto.includes('..')) {
    return { url: comBarraFinal(bruto), origem: null };
  }
  let analisada: URL;
  try {
    analisada = new URL(bruto);
  } catch {
    throw new ErroConfiguracao('VITE_DADOS_URL inválida: precisa ser uma URL absoluta.');
  }
  const local = HOSTS_LOCAIS.has(analisada.hostname);
  const protocoloAceito =
    analisada.protocol === 'https:' || (!producao && local && analisada.protocol === 'http:');
  if (!protocoloAceito) {
    throw new ErroConfiguracao(
      'VITE_DADOS_URL inválida: só https é aceito (http apenas em localhost no desenvolvimento).',
    );
  }
  if (analisada.username !== '' || analisada.password !== '') {
    throw new ErroConfiguracao('VITE_DADOS_URL inválida: não pode conter usuário ou senha.');
  }
  if (analisada.search !== '' || analisada.hash !== '') {
    throw new ErroConfiguracao('VITE_DADOS_URL inválida: não pode conter parâmetros ou fragmento.');
  }
  analisada.pathname = comBarraFinal(analisada.pathname);
  return { url: analisada.href, origem: analisada.origin };
}
