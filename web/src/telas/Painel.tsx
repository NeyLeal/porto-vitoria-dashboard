import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClienteApi } from '../dados/cliente';
import { ErroDados } from '../dados/erros';
import type { Sessao } from '../dados/tipos';
import { usePeriodico } from '../dados/usePeriodico';
import { Carregando, ErroComRepeticao, Vazio } from '../componentes/Estados';
import { FaixaAtualizacao } from '../componentes/FaixaAtualizacao';
import { IconeNavio } from '../componentes/Icones';
import { Rodape } from '../componentes/Rodape';
import {
  DURACAO_RETORNO_MS,
  instanteVerificado,
  MENSAGEM_ERRO_ATUALIZACAO,
  mensagemAtualizadoEm,
  textoUltimaTentativa,
} from '../dominio/atualizacao';
import { formatarDataHora } from '../dominio/formato';
import { FILTROS_FILA_INICIAIS, type FiltrosFila } from '../dominio/fila';
import { FILTROS_INICIAIS, type Filtros } from '../dominio/operacoes';
import { Acessos } from './Acessos';
import { Agora } from './Agora';
import { Coleta } from './Coleta';
import { Fila } from './Fila';

type TelaId = 'agora' | 'fila' | 'acessos' | 'coleta';

const PADRAO_HASH = /^#\/(agora|fila|acessos|coleta)$/;
const MINUTO_MS = 60 * 1000;

interface Props {
  cliente: ClienteApi;
  sessao: Sessao;
  focarAoMontar: boolean;
  onSair: () => void;
}

export function telaDoHash(hash: string, admin: boolean): TelaId {
  const encontrada = (PADRAO_HASH.exec(hash)?.[1] as TelaId | undefined) ?? 'agora';
  return (encontrada === 'acessos' || encontrada === 'coleta') && !admin ? 'agora' : encontrada;
}

export function Painel({ cliente, sessao, focarAoMontar, onSair }: Props) {
  const [coletaNegada, definirColetaNegada] = useState(false);
  const negarColeta = useCallback(() => {
    definirColetaNegada(true);
  }, []);
  const telas: readonly { id: TelaId; rotulo: string }[] = [
    { id: 'agora', rotulo: 'Agora' },
    { id: 'fila', rotulo: 'Fila' },
    ...(sessao.admin ? [{ id: 'acessos' as const, rotulo: 'Acessos' }] : []),
    ...(sessao.admin && !coletaNegada ? [{ id: 'coleta' as const, rotulo: 'Coleta' }] : []),
  ];
  const [hash, definirHash] = useState(() => window.location.hash);
  const [filtros, definirFiltros] = useState<Filtros>(FILTROS_INICIAIS);
  const [filtrosFila, definirFiltrosFila] = useState<FiltrosFila>(FILTROS_FILA_INICIAIS);
  const [agoraMs, definirAgoraMs] = useState(() => Date.now());
  const tela = telaDoHash(hash, sessao.admin);

  useEffect(() => {
    const aoMudarHash = (): void => {
      definirHash(window.location.hash);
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

  useEffect(() => {
    if (focarAoMontar) {
      document.getElementById('conteudo')?.focus();
    }
  }, [focarAoMontar]);

  const carregar = useCallback((sinal: AbortSignal) => cliente.agora(sinal), [cliente]);
  const { dados, erro, carregando, recarregar, recarregarCom } = usePeriodico(carregar);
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
    emAtualizacao.current = true;
    definirAtualizando(true);
    definirRetorno(null);
    definirAgoraMs(Date.now());
    void recarregarCom(carregar).then((resultado) => {
      emAtualizacao.current = false;
      definirAtualizando(false);
      definirAgoraMs(Date.now());
      if (resultado.tipo === 'erro') {
        mostrarRetorno(MENSAGEM_ERRO_ATUALIZACAO);
      } else if (resultado.tipo === 'ok') {
        mostrarRetorno(mensagemAtualizadoEm(instanteVerificado(resultado.dados)));
      }
    });
  }, [carregar, mostrarRetorno, recarregarCom]);

  let conteudo;
  if (tela === 'acessos') {
    conteudo = <Acessos cliente={cliente} />;
  } else if (tela === 'fila') {
    conteudo = <Fila cliente={cliente} agoraMs={agoraMs} filtros={filtrosFila} onFiltros={definirFiltrosFila} />;
  } else if (tela === 'coleta') {
    conteudo = <Coleta cliente={cliente} onRestrito={negarColeta} />;
  } else if (dados === null) {
    if (erro === null) {
      conteudo = carregando && <Carregando />;
    } else if (erro instanceof ErroDados && erro.status === 503 && erro.mensagemApi !== null) {
      conteudo = <Vazio titulo={erro.mensagemApi} detalhe={textoUltimaTentativa(erro) ?? undefined} />;
    } else {
      conteudo = (
        <ErroComRepeticao mensagem="Não foi possível carregar os dados do painel." detalhe={erro.message} onRepetir={recarregar} />
      );
    }
  } else {
    conteudo = (
      <>
        {erro !== null && (
          <ErroComRepeticao
            mensagem={`Não foi possível atualizar; mostrando a leitura do SCE de ${formatarDataHora(dados.lido_em)}.`}
            detalhe={erro.message}
            onRepetir={recarregar}
          />
        )}
        <Agora dados={dados} filtros={filtros} onFiltros={definirFiltros} />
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
            <div className="cabecalho-sessao">
              <span className="usuario" title="Usuário conectado">
                {sessao.usuario}
              </span>
              <button type="button" className="sair" onClick={onSair}>
                Sair
              </button>
            </div>
            <IconeNavio className="logo" />
          </div>
          <FaixaAtualizacao
            dados={dados}
            agoraMs={agoraMs}
            atualizando={atualizando}
            retorno={retorno}
            onAtualizar={atualizarAgora}
          />
          <nav aria-label="Telas">
            <ul className="abas">
              {telas.map((item) => (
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
      <Rodape dados={dados} />
    </>
  );
}
