import { useId } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { Grafico } from '../graficos/Grafico';
import { Tabela, type LinhaTabela } from './Tabela';

interface Props {
  titulo: string;
  descricao: string;
  opcao: EChartsCoreOption;
  colunas: readonly string[];
  linhas: readonly LinhaTabela[];
  altura?: number;
}

export function CartaoGrafico({ titulo, descricao, opcao, colunas, linhas, altura }: Props) {
  const idTitulo = useId();
  return (
    <section className="cartao-grafico" aria-labelledby={idTitulo}>
      <h3 id={idTitulo}>{titulo}</h3>
      <Grafico opcao={opcao} descricao={descricao} altura={altura} />
      <details>
        <summary>Ver como tabela</summary>
        <Tabela legenda={`${titulo} (tabela)`} colunas={colunas} linhas={linhas} />
      </details>
    </section>
  );
}
