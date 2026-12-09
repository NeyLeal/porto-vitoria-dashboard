import { useCallback, useEffect, useMemo, useRef } from 'react';
import { carregarHistorico, type CargaHistorico } from '../dados/carregar';
import { usePeriodico } from '../dados/usePeriodico';
import { Carregando, ErroComRepeticao } from '../componentes/Estados';
import { CAMPOS_HISTORICO, Filtros } from '../componentes/Filtros';
import { TextoLongo } from '../componentes/Celulas';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, Tabela, numerica } from '../componentes/Tabela';
import {
  filtrarVisitas,
  opcoesDeFiltro,
  temFiltroDeCategoria,
  type Filtros as EstadoFiltros,
} from '../dominio/filtros';
import { formatarDataHora, formatarDiaCompleto, formatarHoras, formatarNumero, formatarPorcentagem, SEM_VALOR } from '../dominio/formato';
import {
  MAX_LINHAS_VISITAS,
  mercadoriasDaVisita,
  ordenarVisitas,
  resumoPorDia,
  somaValores,
  toneladasDaVisita,
} from '../dominio/historico';

interface Props {
  base: string;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
  atualizacoes: number;
}

interface ConteudoProps {
  dados: CargaHistorico;
  filtros: EstadoFiltros;
}

function Conteudo({ dados, filtros }: ConteudoProps) {
  const dias = useMemo(() => resumoPorDia(dados.dias, dados.diaInicio), [dados.dias, dados.diaInicio]);
  const visitas = useMemo(
    () => ordenarVisitas(filtrarVisitas(dados.visitas, filtros, dados.diaInicio)),
    [dados.visitas, dados.diaInicio, filtros],
  );
  const exibidas = visitas.slice(0, MAX_LINHAS_VISITAS);
  return (
    <>
      <section aria-labelledby="titulo-resumo-dia">
        <h3 id="titulo-resumo-dia">Resumo por dia</h3>
        {temFiltroDeCategoria(filtros) && (
          <p className="fonte-historico">Os filtros de terminal, carga, sentido e empresa valem só para as visitas.</p>
        )}
        <Tabela
          legenda="Resumo por dia"
          colunas={[
            'Dia',
            numerica('Atracações'),
            numerica('Desatracações'),
            numerica('Espera média'),
            numerica('Ocupação'),
            numerica('Máx. na barra'),
            numerica('Toneladas'),
          ]}
          mensagemVazia="Ainda não há resumo diário neste período. Os dias aparecem aqui depois de cada dia de coleta."
          linhas={dias.map((dia) => ({
            chave: dia.dia,
            celulas: [
              formatarDiaCompleto(dia.dia),
              formatarNumero(dia.atracacoes),
              formatarNumero(dia.desatracacoes),
              formatarHoras(dia.espera_media_barra_h),
              formatarPorcentagem(dia.ocupacao_bercos_pct),
              formatarNumero(dia.na_barra_max),
              formatarNumero(somaValores(dia.toneladas_por_mercadoria)),
            ],
          }))}
        />
      </section>

      <section aria-labelledby="titulo-visitas">
        <h3 id="titulo-visitas">Visitas</h3>
        {visitas.length > exibidas.length && (
          <p className="fonte-historico">
            Mostrando as {formatarNumero(exibidas.length)} visitas mais recentes de {formatarNumero(visitas.length)}.
          </p>
        )}
        <Tabela
          legenda="Visitas"
          colunas={[
            'Navio',
            COLUNA_AGENCIA,
            COLUNA_OPERADOR,
            'Terminal',
            'Berço',
            numerica('Chegou à barra'),
            numerica('Atracou'),
            numerica('Desatracou'),
            numerica('Espera na barra'),
            numerica('Tempo atracado'),
            'Carga',
            numerica('Toneladas'),
          ]}
          mensagemVazia={
            temFiltroDeCategoria(filtros) ? 'Nenhuma visita para esses filtros neste período.' : 'Nenhuma visita neste período.'
          }
          linhas={exibidas.map((visita, indice) => {
            const mercadorias = mercadoriasDaVisita(visita, filtros);
            return {
              chave: `${visita.duv ?? 'sem-duv'}-${String(indice)}`,
              celulas: [
                <TextoLongo texto={visita.navio} />,
                <TextoLongo texto={visita.agencia} />,
                <TextoLongo texto={visita.operador} />,
                visita.terminal ?? SEM_VALOR,
                visita.berco ?? SEM_VALOR,
                formatarDataHora(visita.chegou_barra),
                formatarDataHora(visita.atracou),
                formatarDataHora(visita.desatracou),
                formatarHoras(visita.espera_barra_h),
                formatarHoras(visita.tempo_atracado_h),
                <TextoLongo texto={mercadorias.length === 0 ? null : mercadorias.join('; ')} />,
                formatarNumero(toneladasDaVisita(visita, filtros)),
              ],
            };
          })}
        />
      </section>
    </>
  );
}

export function Historico({ base, filtros, onFiltros, atualizacoes }: Props) {
  const carregar = useCallback(
    (sinal: AbortSignal) => carregarHistorico(base, filtros.periodo, Date.now(), sinal),
    [base, filtros.periodo],
  );
  const { dados, erro, carregando, recarregar } = usePeriodico(carregar);
  const ultimaAtualizacao = useRef(atualizacoes);
  useEffect(() => {
    if (ultimaAtualizacao.current !== atualizacoes) {
      ultimaAtualizacao.current = atualizacoes;
      recarregar();
    }
  }, [atualizacoes, recarregar]);
  const atual = dados !== null && dados.periodo === filtros.periodo ? dados : null;
  const opcoes = useMemo(() => opcoesDeFiltro(atual?.visitas ?? []), [atual]);

  let corpo;
  if (atual === null && erro !== null) {
    corpo = <ErroComRepeticao mensagem="Não foi possível carregar o histórico." detalhe={erro.message} onRepetir={recarregar} />;
  } else if (atual === null) {
    corpo = carregando ? <Carregando mensagem="Carregando histórico…" /> : null;
  } else {
    corpo = (
      <>
        {erro !== null && (
          <ErroComRepeticao mensagem="Não foi possível atualizar o histórico; mostrando os últimos dados." detalhe={erro.message} onRepetir={recarregar} />
        )}
        <Conteudo dados={atual} filtros={filtros} />
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-historico">
      <h2 id="titulo-historico">Histórico</h2>
      <p className="fonte-historico">
        Resumo dos dias anteriores: navios atendidos, espera na barra, ocupação dos berços e cargas. As tabelas enchem com o passar dos dias de coleta.
      </p>
      <Filtros filtros={filtros} opcoes={opcoes} campos={CAMPOS_HISTORICO} onMudar={onFiltros} />
      {corpo}
    </section>
  );
}
