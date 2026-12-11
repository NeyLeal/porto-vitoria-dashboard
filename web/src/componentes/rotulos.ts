import type { TomEtiqueta } from './Celulas';
import type { SentidoCarga, SituacaoFila, SituacaoOperacao, TipoOperacao } from '../dados/tipos';

export const ROTULO_TIPO: Record<TipoOperacao, string> = {
  volume: 'Volume',
  conteiner: 'Contêiner',
  veiculo: 'Veículo',
};

export const ROTULO_SITUACAO: Record<SituacaoOperacao, string> = {
  em_operacao: 'Em operação',
  aguardando: 'Aguardando início',
  encerrada: 'Encerrada',
};

export const TOM_SITUACAO: Record<SituacaoOperacao, TomEtiqueta> = {
  em_operacao: 'azul',
  aguardando: 'amarelo',
  encerrada: 'cinza',
};

export const ROTULO_SITUACAO_FILA: Record<SituacaoFila, string> = {
  na_barra: 'Na barra',
  esperado: 'Esperado',
};

export const TOM_SITUACAO_FILA: Record<SituacaoFila, TomEtiqueta> = {
  na_barra: 'amarelo',
  esperado: 'roxo',
};

export const TOM_SENTIDO: Record<SentidoCarga, TomEtiqueta> = {
  embarque: 'verde-agua',
  desembarque: 'pessego',
};
