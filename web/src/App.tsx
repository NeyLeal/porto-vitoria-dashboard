import { useCallback, useEffect, useState } from 'react';
import { carregarAgora } from './dados/carregar';
import { usePeriodico } from './dados/usePeriodico';
import { Carregando, ErroComRepeticao } from './componentes/Estados';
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
  const { dados, erro, carregando, recarregar } = usePeriodico(carregar);
  const agora = dados?.agora ?? null;

  let conteudo;
  if (tela === 'historico') {
    conteudo = <Historico base={baseDados} agora={agora} filtros={filtros} onFiltros={definirFiltros} />;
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
        {tela === 'fila' && <Fila agora={agora} agoraMs={agoraMs} />}
        {tela === 'linha-do-tempo' && <LinhaDoTempo agora={agora} />}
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
        <h1>Painel do Porto de Vitória</h1>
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
      </header>
      <main id="conteudo" tabIndex={-1}>
        {conteudo}
      </main>
      <Rodape agora={agora} />
    </>
  );
}
