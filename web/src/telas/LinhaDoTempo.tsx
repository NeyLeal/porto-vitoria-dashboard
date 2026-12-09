import { useMemo } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { CartaoGrafico } from '../componentes/CartaoGrafico';
import { Vazio } from '../componentes/Estados';
import { formatarDataHora, formatarPorcentagem, SEM_VALOR } from '../dominio/formato';
import { montarItensGantt } from '../dominio/gantt';
import { opcaoGantt, ROTULO_TIPO_AGENDA } from '../graficos/opcoes';

interface Props {
  agora: DadosAgora;
}

export function LinhaDoTempo({ agora }: Props) {
  const itens = useMemo(() => montarItensGantt(agora), [agora]);
  const opcao = useMemo(() => opcaoGantt(itens), [itens]);
  return (
    <section aria-labelledby="titulo-linha-do-tempo">
      <h2 id="titulo-linha-do-tempo">Linha do tempo</h2>
      {itens.length === 0 ? (
        <Vazio titulo="Nenhuma ocupação programada." detalhe="A agenda dos berços está vazia na última coleta." />
      ) : (
        <CartaoGrafico
          titulo="Ocupação dos berços"
          descricao={`Gráfico de linha do tempo com ${String(itens.length)} ocupações. A tabela abaixo traz os mesmos dados.`}
          opcao={opcao}
          altura={Math.max(240, new Set(itens.map((item) => item.berco)).size * 36 + 90)}
          colunas={['Berço', 'Tipo', 'Descrição', 'Início', 'Fim', 'Progresso']}
          linhas={itens.map((item, indice) => ({
            chave: `${item.berco}-${item.inicio}-${String(indice)}`,
            celulas: [
              item.berco,
              ROTULO_TIPO_AGENDA[item.tipo],
              item.descricao ?? SEM_VALOR,
              formatarDataHora(item.inicio),
              formatarDataHora(item.fim),
              formatarPorcentagem(item.progresso === null ? null : Math.round(item.progresso)),
            ],
          }))}
        />
      )}
    </section>
  );
}
