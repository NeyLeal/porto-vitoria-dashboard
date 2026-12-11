import type { ReactNode } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { Filtros } from '../componentes/Filtros';
import { IconeAncora, IconeRelogio, IconeVisto } from '../componentes/Icones';
import { ListaOperacoes } from '../componentes/ListaOperacoes';
import {
  agruparPorNavio,
  filtrarOperacoes,
  listarOperadores,
  listarTerminais,
  type Filtros as EstadoFiltros,
} from '../dominio/operacoes';

interface Props {
  dados: DadosAgora;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

interface CartaoResumoProps {
  rotulo: string;
  valor: number;
  icone: ReactNode;
}

function CartaoResumo({ rotulo, valor, icone }: CartaoResumoProps) {
  return (
    <li className="cartao-resumo">
      <span className="cartao-icone">{icone}</span>
      <span className="cartao-texto">
        <span className="cartao-valor">{valor}</span>
        <span className="cartao-rotulo">{rotulo}</span>
      </span>
    </li>
  );
}

function contar(quantidade: number, singular: string, plural: string): string {
  return `${String(quantidade)} ${quantidade === 1 ? singular : plural}`;
}

export function Agora({ dados, filtros, onFiltros }: Props) {
  const { resumo } = dados;
  const operacoes = filtrarOperacoes(dados.operacoes, filtros);
  const grupos = agruparPorNavio(operacoes);
  const mensagemVazia =
    dados.operacoes.length === 0 ? 'Nenhuma operação na última leitura do SCE.' : 'Nenhuma operação corresponde aos filtros.';
  return (
    <section aria-labelledby="titulo-agora">
      <h2 id="titulo-agora">Agora</h2>

      <ul className="cartoes" aria-label="Resumo das operações">
        <CartaoResumo rotulo="Em operação" valor={resumo.em_operacao} icone={<IconeAncora />} />
        <CartaoResumo rotulo="Aguardando início" valor={resumo.aguardando} icone={<IconeRelogio />} />
        <CartaoResumo rotulo="Encerradas (48 h)" valor={resumo.encerradas} icone={<IconeVisto />} />
      </ul>

      <section aria-labelledby="titulo-navios">
        <h3 id="titulo-navios">Navios</h3>
        <Filtros
          filtros={filtros}
          operadores={listarOperadores(dados.operacoes)}
          terminais={listarTerminais(dados.operacoes)}
          onMudar={onFiltros}
        />
        <p role="status" className="contagem">
          {contar(grupos.length, 'navio', 'navios')} · {contar(operacoes.length, 'operação', 'operações')}
        </p>
        <ListaOperacoes grupos={grupos} mensagemVazia={mensagemVazia} />
      </section>
    </section>
  );
}
