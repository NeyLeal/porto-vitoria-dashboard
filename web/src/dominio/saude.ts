import type { EtapaColeta, Execucao, ResultadoExecucao } from '../dados/tipos';
import type { TomEtiqueta } from '../componentes/Celulas';
import { SEM_VALOR } from './formato';

export const ROTULO_RESULTADO_EXECUCAO: Record<ResultadoExecucao, string> = {
  ok: 'Ok',
  sem_mudanca: 'Sem mudança',
  falhou: 'Falhou',
  layout_mudou: 'Layout mudou',
  sem_credencial: 'Sem credencial',
  ignorada: 'Ignorada',
};

export const TOM_RESULTADO_EXECUCAO: Record<ResultadoExecucao, TomEtiqueta> = {
  ok: 'verde',
  sem_mudanca: 'azul',
  falhou: 'vermelho',
  layout_mudou: 'roxo',
  sem_credencial: 'amarelo',
  ignorada: 'cinza',
};

export const ROTULO_ETAPA: Record<EtapaColeta, string> = {
  credencial: 'Credencial',
  login_formulario: 'Formulário de login',
  login_envio: 'Envio do login',
  painel: 'Painel',
  painel_encerrado: 'Painel de encerradas',
  viagem: 'Viagem',
  planejamento: 'Planejamento',
  ternos: 'Ternos',
  armazenamento: 'Armazenamento',
  ciclo: 'Ciclo',
};

export const RESULTADOS_DE_FALHA: readonly ResultadoExecucao[] = ['falhou', 'layout_mudou', 'sem_credencial'];

export const ORDEM_RESULTADOS: readonly ResultadoExecucao[] = [
  'ok',
  'sem_mudanca',
  'falhou',
  'layout_mudou',
  'sem_credencial',
  'ignorada',
];

export function filtrarFalhas(execucoes: readonly Execucao[], soFalhas: boolean): Execucao[] {
  return soFalhas ? execucoes.filter((execucao) => RESULTADOS_DE_FALHA.includes(execucao.resultado)) : [...execucoes];
}

const formatadorSegundos = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatarSegundos(ms: number): string {
  return formatadorSegundos.format(ms / 1000);
}

export function rotuloEtapa(etapa: EtapaColeta | null): string {
  return etapa === null ? SEM_VALOR : ROTULO_ETAPA[etapa];
}

export function formatarCartoes(cartoes: number | null): string {
  return cartoes === null ? SEM_VALOR : String(cartoes);
}

export function formatarOcultadas(total: number): string {
  return total === 1
    ? '1 execução com formato inesperado foi ocultada.'
    : `${String(total)} execuções com formato inesperado foram ocultadas.`;
}
