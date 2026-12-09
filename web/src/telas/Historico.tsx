import { useCallback, useMemo } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { carregarHistorico, type CargaHistorico } from '../dados/carregar';
import { usePeriodico } from '../dados/usePeriodico';
import { CartaoGrafico } from '../componentes/CartaoGrafico';
import { Carregando, ErroComRepeticao, Vazio } from '../componentes/Estados';
import { Filtros } from '../componentes/Filtros';
import {
  agregarDiario,
  agregarVisitas,
  ocupacaoPorBerco,
  topN,
  type AgregadoHistorico,
} from '../dominio/agregacoes';
import {
  filtrarVisitas,
  opcoesDeFiltro,
  temFiltroDeCategoria,
  type Filtros as EstadoFiltros,
} from '../dominio/filtros';
import { formatarDia, formatarHoras, formatarNumero, formatarPorcentagem } from '../dominio/formato';
import { opcaoBarras, opcaoLinha, opcaoOcupacao } from '../graficos/opcoes';

interface Props {
  base: string;
  agora: DadosAgora | null;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

const MAX_BARRAS = 10;

function paraLinhas(entradas: readonly (readonly [string, number])[]) {
  return entradas.map(([nome, valor]) => ({ chave: nome, celulas: [nome, formatarNumero(valor)] }));
}

interface ConteudoProps {
  dados: CargaHistorico;
  agora: DadosAgora | null;
  filtros: EstadoFiltros;
}

function Conteudo({ dados, agora, filtros }: ConteudoProps) {
  const visitas = useMemo(
    () => filtrarVisitas(dados.visitas, filtros, dados.diaInicio),
    [dados.visitas, dados.diaInicio, filtros],
  );
  const deVisitas = useMemo(() => agregarVisitas(visitas, filtros), [visitas, filtros]);
  const usarVisitas = temFiltroDeCategoria(filtros) || dados.dias.length === 0;
  const principal: AgregadoHistorico = useMemo(
    () => (usarVisitas ? deVisitas : agregarDiario(dados.dias, dados.diaInicio)),
    [usarVisitas, deVisitas, dados.dias, dados.diaInicio],
  );
  const ocupacao = useMemo(() => {
    const terminais = new Map<string, string | null>((agora?.bercos ?? []).map((berco) => [berco.codigo, berco.terminal]));
    return ocupacaoPorBerco(dados.horas, dados.diaInicio, terminais, filtros.terminal);
  }, [dados.horas, dados.diaInicio, agora, filtros.terminal]);

  const mercadorias = topN(principal.porMercadoria, MAX_BARRAS);
  const terminais = topN(principal.porTerminal, MAX_BARRAS);
  const sentidos = topN(principal.porSentido, MAX_BARRAS);
  const espera = principal.esperaPorDia;

  return (
    <>
      <p className="fonte-historico">
        {usarVisitas
          ? 'Indicadores calculados a partir das visitas de navios do período.'
          : 'Indicadores lidos do resumo diário do período.'}
      </p>
      <ul className="cartoes" aria-label="Indicadores do período">
        <li className="cartao-resumo">
          <span className="cartao-valor">{formatarHoras(principal.esperaMediaH)}</span>
          <span className="cartao-rotulo">Espera média na barra</span>
        </li>
        <li className="cartao-resumo">
          <span className="cartao-valor">{formatarHoras(deVisitas.tempoAtracadoMedioH)}</span>
          <span className="cartao-rotulo">Tempo atracado médio</span>
        </li>
        <li className="cartao-resumo">
          <span className="cartao-valor">{formatarNumero(principal.atracacoes)}</span>
          <span className="cartao-rotulo">Atracações no período</span>
        </li>
      </ul>

      {espera.length === 0 ? (
        <Vazio titulo="Sem dados de espera na barra neste período." />
      ) : (
        <CartaoGrafico
          titulo="Espera média na barra por dia"
          descricao="Gráfico de linha com a espera média na barra, em horas, por dia."
          opcao={opcaoLinha(espera, 'Espera média na barra', 'h')}
          colunas={['Dia', 'Espera média (h)']}
          linhas={espera.map((ponto) => ({ chave: ponto.dia, celulas: [formatarDia(ponto.dia), formatarNumero(ponto.valor)] }))}
        />
      )}

      {ocupacao.length === 0 ? (
        <Vazio titulo="Sem dados de ocupação dos berços neste período." />
      ) : (
        <CartaoGrafico
          titulo="Ocupação por berço"
          descricao="Gráfico de barras com a porcentagem de horas ocupadas de cada berço."
          opcao={opcaoOcupacao(ocupacao)}
          altura={Math.max(240, ocupacao.length * 32 + 60)}
          colunas={['Berço', 'Ocupação', 'Horas observadas']}
          linhas={ocupacao.map((item) => ({
            chave: item.berco,
            celulas: [item.berco, formatarPorcentagem(item.pct), formatarNumero(item.horas)],
          }))}
        />
      )}

      {mercadorias.length === 0 ? (
        <Vazio titulo="Sem toneladas movimentadas neste período." />
      ) : (
        <>
          <CartaoGrafico
            titulo="Toneladas por mercadoria"
            descricao="Gráfico de barras com as toneladas movimentadas por mercadoria."
            opcao={opcaoBarras(mercadorias, 'Toneladas por mercadoria', 't')}
            altura={Math.max(240, mercadorias.length * 32 + 60)}
            colunas={['Mercadoria', 'Toneladas']}
            linhas={paraLinhas(mercadorias)}
          />
          <CartaoGrafico
            titulo="Toneladas por terminal"
            descricao="Gráfico de barras com as toneladas movimentadas por terminal."
            opcao={opcaoBarras(terminais, 'Toneladas por terminal', 't')}
            altura={Math.max(240, terminais.length * 32 + 60)}
            colunas={['Terminal', 'Toneladas']}
            linhas={paraLinhas(terminais)}
          />
          <CartaoGrafico
            titulo="Embarque e desembarque"
            descricao="Gráfico de barras com as toneladas por sentido da operação."
            opcao={opcaoBarras(sentidos, 'Toneladas por sentido', 't')}
            altura={Math.max(200, sentidos.length * 40 + 60)}
            colunas={['Sentido', 'Toneladas']}
            linhas={paraLinhas(sentidos)}
          />
        </>
      )}
    </>
  );
}

export function Historico({ base, agora, filtros, onFiltros }: Props) {
  const carregar = useCallback(
    (sinal: AbortSignal) => carregarHistorico(base, filtros.periodo, Date.now(), sinal),
    [base, filtros.periodo],
  );
  const { dados, erro, carregando, recarregar } = usePeriodico(carregar);
  const atual = dados !== null && dados.periodo === filtros.periodo ? dados : null;
  const opcoes = useMemo(() => opcoesDeFiltro(atual?.visitas ?? []), [atual]);

  let corpo;
  if (atual === null && erro !== null) {
    corpo = <ErroComRepeticao mensagem="Não foi possível carregar o histórico." detalhe={erro.message} onRepetir={recarregar} />;
  } else if (atual === null) {
    corpo = carregando ? <Carregando mensagem="Carregando histórico…" /> : null;
  } else if (!atual.possuiArquivos) {
    corpo = (
      <Vazio
        titulo="O histórico ainda não tem dados."
        detalhe="Os indicadores aparecem depois das primeiras coletas registradas no repositório."
      />
    );
  } else {
    corpo = (
      <>
        {erro !== null && (
          <ErroComRepeticao mensagem="Não foi possível atualizar o histórico; mostrando os últimos dados." detalhe={erro.message} onRepetir={recarregar} />
        )}
        <Conteudo dados={atual} agora={agora} filtros={filtros} />
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-historico">
      <h2 id="titulo-historico">Histórico</h2>
      <Filtros filtros={filtros} opcoes={opcoes} mostrarPeriodo onMudar={onFiltros} />
      {corpo}
    </section>
  );
}
