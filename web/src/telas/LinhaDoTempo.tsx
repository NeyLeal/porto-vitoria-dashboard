import { useMemo } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { CAMPOS_EMPRESA, Filtros } from '../componentes/Filtros';
import { Etiqueta, Progresso, TextoLongo } from '../componentes/Celulas';
import { ROTULO_SITUACAO_ITEM, TOM_SITUACAO_ITEM } from '../componentes/rotulos';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, COLUNA_PROGRESSO, Tabela, numerica } from '../componentes/Tabela';
import { opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora } from '../dominio/formato';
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
          numerica('Atracação'),
          numerica('Saída prevista'),
          COLUNA_PROGRESSO,
        ]}
        mensagemVazia={
          filtros.empresa === null ? 'Nenhuma ocupação programada na última coleta.' : 'Nenhuma ocupação para essa empresa.'
        }
        linhas={itens.map((item, indice) => ({
          chave: `${item.berco}-${item.inicio}-${String(indice)}`,
          celulas: [
            item.berco,
            <TextoLongo texto={item.navio} />,
            <Etiqueta texto={ROTULO_SITUACAO_ITEM[item.situacao]} tom={TOM_SITUACAO_ITEM[item.situacao]} />,
            <TextoLongo texto={item.agencia} />,
            <TextoLongo texto={item.operador} />,
            formatarDataHora(item.inicio),
            formatarDataHora(item.fim),
            <Progresso valor={item.progresso === null ? null : Math.round(item.progresso)} movimentacao={item.movimentacao} />,
          ],
        }))}
      />
    </section>
  );
}
