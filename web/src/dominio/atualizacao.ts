import type { DadosAgora } from '../dados/tipos';
import { formatarHora } from './formato';

const MINUTO_MS = 60 * 1000;
const INTERVALO_COLETA_MIN = 15;

export const DURACAO_RETORNO_MS = 8000;
export const MENSAGEM_ERRO_ATUALIZACAO = 'Não foi possível atualizar agora. Tente de novo em instantes.';
export const MENSAGEM_COLETA_ATRASADA_CLIQUE = 'Coleta atrasada, os dados chegam assim que ela rodar';
export const TITULO_BOTAO_ATUALIZAR =
  'Busca os dados mais recentes já coletados (a coleta roda sozinha a cada ~15 min)';

export function dadosMudaram(anterior: DadosAgora | null, atual: DadosAgora): boolean {
  if (anterior === null) {
    return true;
  }
  return (
    instanteVerificado(anterior) !== instanteVerificado(atual) || anterior.coletado_em !== atual.coletado_em
  );
}

export function mensagemDadosNovos(atual: DadosAgora): string {
  return `Dados novos carregados (verificados às ${formatarHora(instanteVerificado(atual))})`;
}

export function mensagemSemNovidade(atual: DadosAgora, agoraMs: number): string {
  const verificado = instanteVerificado(atual);
  const instante = verificado === null ? Number.NaN : Date.parse(verificado);
  if (Number.isNaN(instante)) {
    return 'Você já está com os dados mais recentes.';
  }
  const proxima = instante + INTERVALO_COLETA_MIN * MINUTO_MS;
  if (proxima <= agoraMs) {
    return MENSAGEM_COLETA_ATRASADA_CLIQUE;
  }
  return `Você já está com os dados mais recentes. Próxima coleta por volta de ${formatarHora(new Date(proxima).toISOString())}`;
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
