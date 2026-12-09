import { useState } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { gravarPeriodoFila, lerPeriodoFila } from '../dados/preferencias';
import { CAMPOS_FILA, Filtros } from '../componentes/Filtros';
import { ListaSuspensa } from '../componentes/ListaSuspensa';
import { Situacao, TextoLongo } from '../componentes/Celulas';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, Tabela, numerica } from '../componentes/Tabela';
import { ROTULO_SITUACAO, TOM_SITUACAO, descreverSentido, resumirCargas } from '../componentes/rotulos';
import { chegadasNoPeriodo, horizonteDasPrevisoes, naBarraComEspera, periodoAlemDoHorizonte } from '../dominio/fila';
import { filtrarNavios, opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora, formatarHoras, SEM_VALOR } from '../dominio/formato';
import { PERIODOS_FILA, periodoFilaValido, textosDoPeriodoFila, type PeriodoFilaId } from '../dominio/periodoFila';

interface Props {
  agora: DadosAgora;
  agoraMs: number;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

function contarNavios(quantidade: number, singular: string, plural: string): string {
  return `${String(quantidade)} ${quantidade === 1 ? singular : plural}`;
}

function descreverDias(dias: number): string {
  return `${String(dias)} ${dias === 1 ? 'dia' : 'dias'}`;
}

export function Fila({ agora, agoraMs, filtros, onFiltros }: Props) {
  const [periodo, definirPeriodo] = useState<PeriodoFilaId>(lerPeriodoFila);
  const opcoes = opcoesDeFiltro(agora.navios);
  const navios = filtrarNavios(agora.navios, { ...filtros, carga: null, sentido: null });
  const naBarra = naBarraComEspera(navios, agoraMs);
  const chegadas = chegadasNoPeriodo(navios, agoraMs, periodo);
  const horizonte = horizonteDasPrevisoes(agora.navios, agoraMs);
  const textos = textosDoPeriodoFila(periodo);

  const mudarPeriodo = (valor: string): void => {
    const escolhido = periodoFilaValido(valor);
    definirPeriodo(escolhido);
    gravarPeriodoFila(escolhido);
  };

  return (
    <section aria-labelledby="titulo-fila">
      <h2 id="titulo-fila">Fila</h2>
      <Filtros filtros={filtros} opcoes={opcoes} campos={CAMPOS_FILA} onMudar={onFiltros} />
      <section aria-labelledby="titulo-na-barra">
        <h3 id="titulo-na-barra">Na barra, aguardando atracação</h3>
        <p className="contagem" role="status">
          {contarNavios(naBarra.length, 'navio na barra', 'navios na barra')}
        </p>
        <Tabela
          legenda="Navios na barra com horas de espera"
          colunas={['Navio', COLUNA_AGENCIA, COLUNA_OPERADOR, numerica('Chegou à barra'), numerica('Espera'), 'Situação', 'Terminal', 'Carga']}
          mensagemVazia="Nenhum navio na barra agora."
          linhas={naBarra.map(({ navio, horasEspera }, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              <TextoLongo texto={navio.navio} />,
              <TextoLongo texto={navio.agencia} />,
              <TextoLongo texto={navio.operador} />,
              formatarDataHora(navio.chegada_barra),
              formatarHoras(horasEspera),
              <Situacao
                texto={ROTULO_SITUACAO.na_barra}
                tom={TOM_SITUACAO.na_barra}
                sentido={descreverSentido(navio.cargas)}
              />,
              navio.terminal ?? SEM_VALOR,
              <TextoLongo texto={resumirCargas(navio.cargas)} />,
            ],
          }))}
        />
      </section>
      <section aria-labelledby="titulo-chegadas">
        <h3 id="titulo-chegadas">{textos.titulo}</h3>
        <p className="contagem" role="status">
          {contarNavios(chegadas.length, 'navio previsto', 'navios previstos')}
        </p>
        <form className="filtros" aria-label="Período das chegadas" onSubmit={(evento) => { evento.preventDefault(); }}>
          <ListaSuspensa
            rotulo="Período"
            valor={periodo}
            opcoes={PERIODOS_FILA.map((opcao) => ({ valor: opcao.id, rotulo: opcao.rotulo }))}
            onMudar={mudarPeriodo}
          />
        </form>
        <p className="contagem horizonte">
          {horizonte === null ? (
            'Não há previsões disponíveis.'
          ) : (
            <>
              {`Previsões disponíveis até ${horizonte.dia} (${descreverDias(horizonte.dias)}).`}
              {periodoAlemDoHorizonte(periodo, horizonte, agoraMs) &&
                ` As previsões vão só até ${horizonte.dia}, antes do fim do período escolhido.`}
            </>
          )}
        </p>
        <Tabela
          legenda={textos.legenda}
          colunas={['Navio', COLUNA_AGENCIA, COLUNA_OPERADOR, numerica('Chegada prevista'), 'Situação', 'Terminal', 'Carga']}
          mensagemVazia={textos.vazia}
          linhas={chegadas.map((navio, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              <TextoLongo texto={navio.navio} />,
              <TextoLongo texto={navio.agencia} />,
              <TextoLongo texto={navio.operador} />,
              formatarDataHora(navio.eta),
              <Situacao
                texto={ROTULO_SITUACAO.esperado}
                tom={TOM_SITUACAO.esperado}
                sentido={descreverSentido(navio.cargas)}
              />,
              navio.terminal ?? SEM_VALOR,
              <TextoLongo texto={resumirCargas(navio.cargas)} />,
            ],
          }))}
        />
      </section>
    </section>
  );
}
