import type { DadosAgora } from '../dados/tipos';
import { formatarHora } from './formato';

const MINUTO_MS = 60 * 1000;

export const LIMITE_ATUALIZACAO_MIN = 20;
export const DURACAO_RETORNO_MS = 8000;
export const MENSAGEM_ERRO_ATUALIZACAO = 'Falha ao atualizar';
export const TITULO_BOTAO_ATUALIZAR = `Busca dados novos se a última atualização tiver mais de ${String(LIMITE_ATUALIZACAO_MIN)} min`;

export function atualizacaoNecessaria(minutos: number | null): boolean {
  return minutos === null || minutos > LIMITE_ATUALIZACAO_MIN;
}

export function mensagemAtualizadoEm(iso: string | null): string {
  return `Dados atualizados em ${formatarHora(iso)}`;
}

export const LIMITE_ATRASO_MIN = 60;

export function instanteVerificado(agora: DadosAgora): string | null {
  return agora.verificado_em ?? agora.coletado_em;
}

export function minutosDesde(iso: string | null, agoraMs: number): number | null {
  if (iso === null) {
    return null;
  }
  const instante = Date.parse(iso);
  if (Number.isNaN(instante)) {
    return null;
  }
  return Math.max(0, Math.floor((agoraMs - instante) / MINUTO_MS));
}

export function coletaAtrasada(minutos: number | null): boolean {
  return minutos !== null && minutos > LIMITE_ATRASO_MIN;
}

export function descreverTempoRelativo(minutos: number): string {
  if (minutos < 1) {
    return 'agora há pouco';
  }
  if (minutos < 60) {
    return `há ${String(minutos)} min`;
  }
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas >= 24) {
    const dias = Math.floor(horas / 24);
    return `há ${String(dias)} ${dias === 1 ? 'dia' : 'dias'}`;
  }
  return resto === 0 ? `há ${String(horas)} h` : `há ${String(horas)} h ${String(resto)} min`;
}
