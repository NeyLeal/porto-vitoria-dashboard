import { useCallback, useState } from 'react';
import type { ClienteApi } from '../dados/cliente';
import { ErroDados } from '../dados/erros';
import { INTERVALO_FILA_MS } from '../dados/limites';
import { gravarPeriodoFila, lerPeriodoFila } from '../dados/preferencias';
import type { DadosFila, NavioFila } from '../dados/tipos';
import { usePeriodico } from '../dados/usePeriodico';
import { Carregando, ErroComRepeticao, Vazio } from '../componentes/Estados';
import { opcoesPersistentes } from '../componentes/Filtros';
import { ListaFila, type LinhaFila } from '../componentes/ListaFila';
import { ListaSuspensa } from '../componentes/ListaSuspensa';
import {
  AVISO_FILA_DESATUALIZADA,
  chegadasNoPeriodo,
  descreverDias,
  filtrarNaviosFila,
  type FiltrosFila,
  horizonteDasPrevisoes,
  listarOperadoresFila,
  listarTerminaisFila,
  naBarraComEspera,
  periodoAlemDoHorizonte,
  textoFontesComFalha,
} from '../dominio/fila';
import { formatarDataHora, formatarHora, formatarHoras } from '../dominio/formato';
import { PERIODOS_FILA, periodoFilaValido, textosDoPeriodoFila, type PeriodoFilaId } from '../dominio/periodoFila';

interface Props {
  cliente: ClienteApi;
  agoraMs: number;
  filtros: FiltrosFila;
  onFiltros: (filtros: FiltrosFila) => void;
}

function contar(quantidade: number, singular: string, plural: string): string {
  return `${String(quantidade)} ${quantidade === 1 ? singular : plural}`;
}

function identidadeNavio(navio: NavioFila): string {
  return navio.duv !== null
    ? JSON.stringify(['duv', navio.duv])
    : JSON.stringify(['visita', navio.navio, navio.situacao, navio.chegada_barra, navio.eta, navio.agencia, navio.terminal]);
}

interface PropsConteudo {
  dados: DadosFila;
  agoraMs: number;
  filtros: FiltrosFila;
  onFiltros: (filtros: FiltrosFila) => void;
}

function Conteudo({ dados, agoraMs, filtros, onFiltros }: PropsConteudo) {
  const [periodo, definirPeriodo] = useState<PeriodoFilaId>(lerPeriodoFila);
  const navios = filtrarNaviosFila(dados.navios, filtros);
  const naBarra = naBarraComEspera(navios, agoraMs);
  const chegadas = chegadasNoPeriodo(navios, agoraMs, periodo);
  const horizonte = horizonteDasPrevisoes(dados.navios, agoraMs);
  const textos = textosDoPeriodoFila(periodo);
  const avisoFontes = textoFontesComFalha(dados.fontes);
  const ocorrencias = new Map<string, number>();
  for (const navio of dados.navios) {
    const identidade = identidadeNavio(navio);
    ocorrencias.set(identidade, (ocorrencias.get(identidade) ?? 0) + 1);
  }
  const criarLinha = (navio: NavioFila, indice: number): Pick<LinhaFila, 'chave' | 'estavel'> => {
    const identidade = identidadeNavio(navio);
    const estavel = ocorrencias.get(identidade) === 1;
    return { chave: estavel ? identidade : `${identidade}-${String(indice)}`, estavel };
  };

  const linhasBarra: LinhaFila[] = naBarra.map(({ navio, horasEspera }, indice) => ({
    ...criarLinha(navio, indice),
    navio,
    tempo: formatarDataHora(navio.chegada_barra),
    espera: formatarHoras(horasEspera),
  }));
  const linhasChegadas: LinhaFila[] = chegadas.map((navio, indice) => ({
    ...criarLinha(navio, indice),
    navio,
    tempo: formatarDataHora(navio.eta),
  }));

  const mudarPeriodo = (valor: string): void => {
    const escolhido = periodoFilaValido(valor);
    definirPeriodo(escolhido);
    gravarPeriodoFila(escolhido);
  };

  return (
    <>
      <div className="faixa-fila">
        <p>
          Fila da Vports recebida às <time dateTime={dados.recebido_em}>{formatarHora(dados.recebido_em)}</time>
        </p>
        {dados.desatualizada && (
          <p className="faixa-aviso" role="status">
            <span aria-hidden="true">⚠</span> {AVISO_FILA_DESATUALIZADA}
          </p>
        )}
        {avisoFontes !== null && (
          <p className="faixa-aviso" role="status">
            <span aria-hidden="true">⚠</span> {avisoFontes}
          </p>
        )}
      </div>
      <form
        className="filtros"
        aria-label="Filtros da fila"
        onSubmit={(evento) => {
          evento.preventDefault();
        }}
      >
        <ListaSuspensa
          rotulo="Operador"
          valor={filtros.operador ?? ''}
          opcoes={opcoesPersistentes(listarOperadoresFila(dados.navios), filtros.operador, 'Todos os operadores')}
          onMudar={(valor) => {
            onFiltros({ ...filtros, operador: valor === '' ? null : valor });
          }}
        />
        <ListaSuspensa
          rotulo="Terminal"
          valor={filtros.terminal ?? ''}
          opcoes={opcoesPersistentes(listarTerminaisFila(dados.navios), filtros.terminal, 'Todos os terminais')}
          onMudar={(valor) => {
            onFiltros({ ...filtros, terminal: valor === '' ? null : valor });
          }}
        />
      </form>
      <p role="status" className="contagem">
        {contar(navios.length, 'navio', 'navios')}
      </p>
      {dados.navios_ocultos > 0 && (
        <p className="contagem">
          {contar(dados.navios_ocultos, 'navio com formato inesperado foi ocultado', 'navios com formato inesperado foram ocultados')}.
        </p>
      )}

      <section aria-labelledby="titulo-na-barra">
        <h3 id="titulo-na-barra">Na barra, aguardando atracação</h3>
        <p className="contagem" role="status">
          {contar(naBarra.length, 'navio na barra', 'navios na barra')}
        </p>
        <ListaFila
          linhas={linhasBarra}
          situacao="na_barra"
          rotuloTempo="Chegou à barra"
          comEspera
          rotuloLista="Navios na barra com horas de espera"
          mensagemVazia="Nenhum navio na barra agora."
        />
      </section>

      <section aria-labelledby="titulo-chegadas">
        <h3 id="titulo-chegadas">{textos.titulo}</h3>
        <p className="contagem" role="status">
          {contar(chegadas.length, 'navio previsto', 'navios previstos')}
        </p>
        <form
          className="filtros"
          aria-label="Período das chegadas"
          onSubmit={(evento) => {
            evento.preventDefault();
          }}
        >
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
        <ListaFila
          linhas={linhasChegadas}
          situacao="esperado"
          rotuloTempo="Chegada prevista"
          comEspera={false}
          rotuloLista={textos.legenda}
          mensagemVazia={textos.vazia}
        />
      </section>
    </>
  );
}

export function Fila({ cliente, agoraMs, filtros, onFiltros }: Props) {
  const carregar = useCallback((sinal: AbortSignal) => cliente.fila(sinal), [cliente]);
  const { dados, erro, carregando, recarregar } = usePeriodico(carregar, INTERVALO_FILA_MS);

  let corpo;
  if (dados === null) {
    if (erro === null) {
      corpo = carregando && <Carregando />;
    } else if (erro instanceof ErroDados && erro.status === 503 && erro.mensagemApi !== null) {
      corpo = <Vazio titulo={erro.mensagemApi} />;
    } else {
      corpo = (
        <ErroComRepeticao mensagem="Não foi possível carregar a fila." detalhe={erro.message} onRepetir={recarregar} />
      );
    }
  } else {
    corpo = (
      <>
        {erro !== null && (
          <ErroComRepeticao
            mensagem={`Não foi possível atualizar; mostrando a fila recebida às ${formatarHora(dados.recebido_em)}.`}
            detalhe={erro.message}
            onRepetir={recarregar}
          />
        )}
        <Conteudo dados={dados} agoraMs={agoraMs} filtros={filtros} onFiltros={onFiltros} />
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-fila">
      <h2 id="titulo-fila">Fila</h2>
      {corpo}
    </section>
  );
}
