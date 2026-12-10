import type { ResultadoAcesso } from '../dados/tipos';

export const DIAS_ACESSOS = [7, 30, 90] as const;

export type DiasAcessos = (typeof DIAS_ACESSOS)[number];

export const DIAS_ACESSOS_PADRAO: DiasAcessos = 7;

export function diasAcessosValido(valor: unknown): DiasAcessos {
  return DIAS_ACESSOS.find((dias) => dias === valor) ?? DIAS_ACESSOS_PADRAO;
}

export const ROTULO_RESULTADO_ACESSO: Record<ResultadoAcesso, string> = {
  entrou: 'Entrou',
  falhou: 'Falhou',
  bloqueado: 'Bloqueado',
  saiu: 'Saiu',
};
