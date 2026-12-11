import type { DadosAgora, MotivoColeta } from '../dados/tipos';
import { formatarHora } from './formato';

const MINUTO_MS = 60 * 1000;

export const DURACAO_RETORNO_MS = 8000;
export const MENSAGEM_ERRO_ATUALIZACAO = 'Falha ao atualizar';
export const TITULO_BOTAO_ATUALIZAR = 'Busca agora os dados mais recentes';

export const MOTIVO_PADRAO = 'erro interno na coleta';
export const FALHAS_SEGUIDAS_AVISO = 3;

const TEXTO_MOTIVO: Partial<Record<MotivoColeta, string>> = {
  sem_sessao: 'o acesso ao SCE expirou e o novo login não entrou',
  login_recusado: 'o SCE recusou o login',
  login_em_espera: 'novo login em espera por 30 min depois de uma recusa',
  tempo_esgotado: 'o SCE demorou a responder',
  http_status: 'o SCE respondeu com erro',
  rede: 'sem conexão com o SCE',
  layout_mudou: 'o formato da página do SCE mudou',
  sem_credencial: 'falta a credencial de acesso ao SCE',
};

export function textoMotivo(motivo: MotivoColeta | null): string {
  return (motivo === null ? undefined : TEXTO_MOTIVO[motivo]) ?? MOTIVO_PADRAO;
}

export function textoFalhasSeguidas(falhas: number | null): string {
  return falhas !== null && falhas >= FALHAS_SEGUIDAS_AVISO ? ` (${String(falhas)} tentativas seguidas)` : '';
}

export function mensagemAtualizadoEm(iso: string | null): string {
  return `Dados atualizados em ${formatarHora(iso)}`;
}

export function instanteVerificado(dados: DadosAgora): string {
  return dados.verificado_em ?? dados.lido_em;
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

export function textoUltimaTentativa(erro: {
  motivo: MotivoColeta | null;
  falhas_seguidas: number | null;
  ultima_execucao: string | null;
}): string | null {
  if (erro.motivo === null) {
    return null;
  }
  const descricao = `${textoMotivo(erro.motivo)}${textoFalhasSeguidas(erro.falhas_seguidas)}.`;
  return erro.ultima_execucao === null
    ? `Última tentativa: ${descricao}`
    : `Última tentativa às ${formatarHora(erro.ultima_execucao)}: ${descricao}`;
}
