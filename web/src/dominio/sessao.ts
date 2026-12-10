import { ehAborto, ErroDados } from '../dados/erros';

export const MENSAGEM_SEM_CONEXAO = 'Não foi possível conectar. Tente de novo.';
export const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre de novo.';
export const MENSAGEM_SESSAO_NAO_MANTIDA = 'Não foi possível manter a sessão. Tente de novo.';
export const MENSAGEM_SESSAO_NAO_VERIFICADA = 'Não foi possível verificar a sessão. Tente de novo.';
export const MENSAGEM_LOGIN_FALHOU = 'Não foi possível entrar. Tente de novo.';

const MENSAGEM_POR_STATUS: Readonly<Record<number, string>> = {
  400: 'Informe usuário e senha.',
  401: 'Usuário ou senha inválidos.',
  429: 'Muitas tentativas. Tente de novo em 15 minutos.',
};

export function mensagemDeLogin(erro: unknown): string {
  if (erro instanceof ErroDados) {
    if (erro.tipo === 'rede') {
      return MENSAGEM_SEM_CONEXAO;
    }
    if (erro.tipo === 'http' && erro.status !== null) {
      const fixa = MENSAGEM_POR_STATUS[erro.status];
      return fixa === undefined ? MENSAGEM_LOGIN_FALHOU : (erro.mensagemApi ?? fixa);
    }
    return MENSAGEM_LOGIN_FALHOU;
  }
  return ehAborto(erro) ? MENSAGEM_SEM_CONEXAO : MENSAGEM_LOGIN_FALHOU;
}

export function mensagemDeVerificacao(erro: unknown): string | null {
  if (erro instanceof ErroDados && erro.tipo === 'http' && erro.status === 401) {
    return null;
  }
  if (erro instanceof ErroDados && erro.tipo === 'rede') {
    return MENSAGEM_SEM_CONEXAO;
  }
  return MENSAGEM_SESSAO_NAO_VERIFICADA;
}
