import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { carregarAgora, criarCarregadorDoClique } from './dados/carregar';
import {
  atualizacaoNecessaria,
  DURACAO_RETORNO_MS,
  instanteVerificado,
  MENSAGEM_ERRO_ATUALIZACAO,
  mensagemAtualizadoEm,
  minutosDesde,
} from './dominio/atualizacao';
import { usePeriodico } from './dados/usePeriodico';
import { Carregando, ErroComRepeticao } from './componentes/Estados';
import { IconeNavio } from './componentes/Icones';
import { FaixaAtualizacao } from './componentes/FaixaAtualizacao';
import { Rodape } from './componentes/Rodape';
import { FILTROS_INICIAIS, type Filtros } from './dominio/filtros';
import { formatarDataHora } from './dominio/formato';
import { Agora } from './telas/Agora';
import { Fila } from './telas/Fila';
import { Historico } from './telas/Historico';
import { LinhaDoTempo } from './telas/LinhaDoTempo';

type TelaId = 'agora' | 'fila' | 'linha-do-tempo' | 'historico';

const TELAS: readonly { id: TelaId; rotulo: string }[] = [
  { id: 'agora', rotulo: 'Agora' },
  { id: 'fila', rotulo: 'Fila' },
  { id: 'linha-do-tempo', rotulo: 'Linha do tempo' },
  { id: 'historico', rotulo: 'Histórico' },
];

const PADRAO_HASH = /^#\/(agora|fila|linha-do-tempo|historico)$/;
const MINUTO_MS = 60 * 1000;

function telaDoHash(hash: string): TelaId {
  const encontrada = PADRAO_HASH.exec(hash);
  return (encontrada?.[1] as TelaId | undefined) ?? 'agora';
}

interface Props {
  baseDados?: string;
}

export function App({ baseDados = __DADOS_URL__ }: Props) {
  const [tela, definirTela] = useState<TelaId>(() => telaDoHash(window.location.hash));
  const [filtros, definirFiltros] = useState<Filtros>(FILTROS_INICIAIS);
  const [agoraMs, definirAgoraMs] = useState(() => Date.now());
  const [atualizacoes, definirAtualizacoes] = useState(0);

  useEffect(() => {
    const aoMudarHash = (): void => {
      definirTela(telaDoHash(window.location.hash));
    };
    window.addEventListener('hashchange', aoMudarHash);
    return () => {
      window.removeEventListener('hashchange', aoMudarHash);
    };
  }, []);

  useEffect(() => {
    const temporizador = setInterval(() => {
      definirAgoraMs(Date.now());
    }, MINUTO_MS);
    return () => {
      clearInterval(temporizador);
    };
  }, []);

  const carregar = useCallback((sinal: AbortSignal) => carregarAgora(baseDados, sinal), [baseDados]);
  const { dados, erro, carregando, recarregar, recarregarCom } = usePeriodico(carregar);
  const agora = dados?.agora ?? null;
  const carregadorDoClique = useMemo(() => criarCarregadorDoClique(baseDados), [baseDados]);
  const emAtualizacao = useRef(false);
  const temporizadorRetorno = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [atualizando, definirAtualizando] = useState(false);
  const [retorno, definirRetorno] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (temporizadorRetorno.current !== null) {
        clearTimeout(temporizadorRetorno.current);
      }
    },
    [],
  );

  const mostrarRetorno = useCallback((texto: string) => {
    if (temporizadorRetorno.current !== null) {
      clearTimeout(temporizadorRetorno.current);
    }
    definirRetorno(texto);
    temporizadorRetorno.current = setTimeout(() => {
      definirRetorno(null);
      temporizadorRetorno.current = null;
    }, DURACAO_RETORNO_MS);
  }, []);

  const atualizarAgora = useCallback(() => {
    if (emAtualizacao.current) {
      return;
    }
    const instanteAtual = Date.now();
    const verificado = agora === null ? null : instanteVerificado(agora);
    if (!atualizacaoNecessaria(minutosDesde(verificado, instanteAtual))) {
      definirAgoraMs(instanteAtual);
      mostrarRetorno(mensagemAtualizadoEm(verificado));
      return;
    }
    emAtualizacao.current = true;
    definirAtualizando(true);
    definirRetorno(null);
    definirAgoraMs(Date.now());
    definirAtualizacoes((anterior) => anterior + 1);
    void recarregarCom(carregadorDoClique).then((resultado) => {
      emAtualizacao.current = false;
      definirAtualizando(false);
      definirAgoraMs(Date.now());
      if (resultado.tipo === 'erro') {
        mostrarRetorno(MENSAGEM_ERRO_ATUALIZACAO);
      } else if (resultado.tipo === 'ok') {
        mostrarRetorno(mensagemAtualizadoEm(instanteVerificado(resultado.dados.agora)));
      }
    });
  }, [agora, carregadorDoClique, mostrarRetorno, recarregarCom]);

  let conteudo;
  if (tela === 'historico') {
    conteudo = <Historico base={baseDados} filtros={filtros} onFiltros={definirFiltros} atualizacoes={atualizacoes} />;
  } else if (agora === null) {
    conteudo =
      erro !== null ? (
        <ErroComRepeticao mensagem="Não foi possível carregar os dados do painel." detalhe={erro.message} onRepetir={recarregar} />
      ) : (
        carregando && <Carregando />
      );
  } else {
    conteudo = (
      <>
        {erro !== null && (
          <ErroComRepeticao
            mensagem={`Não foi possível atualizar; mostrando os dados da coleta de ${formatarDataHora(agora.coletado_em)}.`}
            detalhe={erro.message}
            onRepetir={recarregar}
          />
        )}
        {tela === 'agora' && <Agora agora={agora} filtros={filtros} onFiltros={definirFiltros} />}
        {tela === 'fila' && <Fila agora={agora} agoraMs={agoraMs} filtros={filtros} onFiltros={definirFiltros} />}
        {tela === 'linha-do-tempo' && <LinhaDoTempo agora={agora} filtros={filtros} onFiltros={definirFiltros} />}
      </>
    );
  }

  return (
    <>
      <a
        className="pular"
        href="#conteudo"
        onClick={(evento) => {
          evento.preventDefault();
          document.getElementById('conteudo')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <header className="cabecalho">
        <div className="cabecalho-miolo">
          <div className="cabecalho-topo">
            <h1>Painel do Porto de Vitória</h1>
            <IconeNavio className="logo" />
          </div>
          <FaixaAtualizacao
            agora={agora}
            agoraMs={agoraMs}
            atualizando={atualizando}
            retorno={retorno}
            onAtualizar={atualizarAgora}
          />
          <nav aria-label="Telas">
            <ul className="abas">
              {TELAS.map((item) => (
                <li key={item.id}>
                  <a href={`#/${item.id}`} aria-current={tela === item.id ? 'page' : undefined}>
                    {item.rotulo}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1}>
        {conteudo}
      </main>
      <Rodape agora={agora} />
    </>
  );
}
