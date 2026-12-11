import type { TomEtiqueta } from './Celulas';
import type { SituacaoOperacao, TipoOperacao } from '../dados/tipos';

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
