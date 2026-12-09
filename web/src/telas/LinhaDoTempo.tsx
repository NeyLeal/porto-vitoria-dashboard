import { useMemo } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { CAMPOS_EMPRESA, Filtros } from '../componentes/Filtros';
import { ROTULO_SITUACAO_ITEM } from '../componentes/rotulos';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, Tabela } from '../componentes/Tabela';
import { opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora, formatarPorcentagem, SEM_VALOR } from '../dominio/formato';
import { linhaDoTempoDaEmpresa } from '../dominio/linhaDoTempo';

interface Props {
  agora: DadosAgora;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

export function LinhaDoTempo({ agora, filtros, onFiltros }: Props) {
  const itens = useMemo(() => linhaDoTempoDaEmpresa(agora, filtros.empresa), [agora, filtros.empresa]);
  const opcoes = useMemo(() => opcoesDeFiltro(agora.navios), [agora]);
  return (
    <section aria-labelledby="titulo-linha-do-tempo">
      <h2 id="titulo-linha-do-tempo">Linha do tempo</h2>
      <Filtros filtros={filtros} opcoes={opcoes} campos={CAMPOS_EMPRESA} onMudar={onFiltros} />
      <Tabela
        legenda="Ocupação dos berços"
        colunas={[
          'Berço',
          'Navio',
          'Situação',
          COLUNA_AGENCIA,
          COLUNA_OPERADOR,
          'Atracou / atracação prevista',
          'Saída prevista',
          'Progresso',
        ]}
        mensagemVazia={
          filtros.empresa === null ? 'Nenhuma ocupação programada na última coleta.' : 'Nenhuma ocupação para essa empresa.'
        }
        linhas={itens.map((item, indice) => ({
          chave: `${item.berco}-${item.inicio}-${String(indice)}`,
          celulas: [
            item.berco,
            item.navio ?? SEM_VALOR,
            ROTULO_SITUACAO_ITEM[item.situacao],
            item.agencia ?? SEM_VALOR,
            item.operador ?? SEM_VALOR,
            formatarDataHora(item.inicio),
            formatarDataHora(item.fim),
            formatarPorcentagem(item.progresso === null ? null : Math.round(item.progresso)),
          ],
        }))}
      />
    </section>
  );
}
