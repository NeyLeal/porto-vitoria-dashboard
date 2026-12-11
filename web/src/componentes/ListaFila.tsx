import { useId, useState, type ReactNode } from 'react';
import type { NavioFila, SituacaoFila } from '../dados/tipos';
import { listarSentidos, resumirCargas, ROTULO_SENTIDO } from '../dominio/fila';
import { SEM_VALOR } from '../dominio/formato';
import { Etiqueta, TextoLongo } from './Celulas';
import { DetalheNavioFila } from './DetalheNavioFila';
import { IconeSeta } from './Icones';
import { ROTULO_SITUACAO_FILA, TOM_SENTIDO, TOM_SITUACAO_FILA } from './rotulos';
import { useCelular } from './useCelular';
import { useDetalheExpansivel } from './useDetalheExpansivel';

export interface LinhaFila {
  chave: string;
  estavel: boolean;
  navio: NavioFila;
  tempo: string;
  espera?: string;
}

interface PropsLista {
  linhas: readonly LinhaFila[];
  situacao: SituacaoFila;
  rotuloTempo: string;
  comEspera: boolean;
  rotuloLista: string;
  mensagemVazia: string;
}

function Celula({ rotulo, classe, children }: { rotulo: string; classe?: string; children: ReactNode }) {
  return (
    <div className={classe === undefined ? 'celula' : `celula ${classe}`}>
      <span className="rotulo-celula">{rotulo}</span>
      <span className="valor-celula">{children}</span>
    </div>
  );
}

interface PropsLinha {
  linha: LinhaFila;
  situacao: SituacaoFila;
  rotuloTempo: string;
  comEspera: boolean;
  aberto: boolean;
  celular: boolean;
  onAlternar: () => void;
  onFechar: () => void;
}

function LinhaNavio({ linha, situacao, rotuloTempo, comEspera, aberto, celular, onAlternar, onFechar }: PropsLinha) {
  const base = useId();
  const idDetalhe = `${base}-detalhe`;
  const idTitulo = `${base}-titulo`;
  const { botao, titulo, painel, itemRef, fecharComFoco } = useDetalheExpansivel({ aberto, celular, onFechar });
  const { navio } = linha;
  return (
    <li ref={itemRef} className={aberto ? 'grupo grupo-aberto' : 'grupo'}>
      <div className="grupo-linha">
        <div className="op">
          <div className="celula celula-navio">
            <button
              ref={botao}
              type="button"
              className="navio-botao"
              aria-expanded={aberto}
              aria-controls={idDetalhe}
              onClick={onAlternar}
            >
              <IconeSeta className="navio-seta" />
              <span className="navio-nome">{navio.navio}</span>
            </button>
          </div>
          <Celula rotulo="Agência">
            <TextoLongo texto={navio.agencia} />
          </Celula>
          <Celula rotulo="Operador">
            <TextoLongo texto={navio.operador} />
          </Celula>
          <Celula rotulo={rotuloTempo}>{linha.tempo}</Celula>
          {comEspera && <Celula rotulo="Espera">{linha.espera ?? SEM_VALOR}</Celula>}
          <Celula rotulo="Situação">
            <Etiqueta texto={ROTULO_SITUACAO_FILA[situacao]} tom={TOM_SITUACAO_FILA[situacao]} />
            {listarSentidos(navio.cargas).map((sentido) => (
              <Etiqueta key={sentido} texto={ROTULO_SENTIDO[sentido]} tom={TOM_SENTIDO[sentido]} />
            ))}
          </Celula>
          <Celula rotulo="Terminal">{navio.terminal ?? SEM_VALOR}</Celula>
          <Celula rotulo="Carga">
            <TextoLongo texto={resumirCargas(navio.cargas)} />
          </Celula>
        </div>
      </div>
      {aberto && (
        <section
          ref={painel}
          id={idDetalhe}
          className={celular ? 'detalhe detalhe-celular' : 'detalhe'}
          role={celular ? 'dialog' : undefined}
          aria-modal={celular ? true : undefined}
          aria-labelledby={idTitulo}
        >
          {celular && (
            <button type="button" className="detalhe-voltar" onClick={fecharComFoco}>
              Voltar
            </button>
          )}
          <h4 id={idTitulo} ref={titulo} tabIndex={-1}>
            Detalhe de {navio.navio}
          </h4>
          <DetalheNavioFila navio={navio} />
        </section>
      )}
    </li>
  );
}

export function ListaFila({ linhas, situacao, rotuloTempo, comEspera, rotuloLista, mensagemVazia }: PropsLista) {
  const [aberto, definirAberto] = useState<{ chave: string; navio: NavioFila; estavel: boolean } | null>(null);
  const celular = useCelular();
  const corresponde = (linha: LinhaFila): boolean =>
    aberto?.chave === linha.chave && (aberto.estavel ? linha.estavel : aberto.navio === linha.navio);

  if (aberto !== null && !linhas.some(corresponde)) {
    definirAberto(null);
  }

  if (linhas.length === 0) {
    return <p className="estado estado-vazio">{mensagemVazia}</p>;
  }
  const colunas = [
    'Navio',
    'Agência',
    'Operador',
    rotuloTempo,
    ...(comEspera ? ['Espera'] : []),
    'Situação',
    'Terminal',
    'Carga',
  ];
  return (
    <div className={comEspera ? 'lista-operacoes lista-fila-8' : 'lista-operacoes lista-fila-7'}>
      <div className="lista-cabecalho" aria-hidden="true">
        {colunas.map((coluna) => (
          <span key={coluna}>{coluna}</span>
        ))}
      </div>
      <ul className="grupos" aria-label={rotuloLista}>
        {linhas.map((linha) => (
          <LinhaNavio
            key={linha.chave}
            linha={linha}
            situacao={situacao}
            rotuloTempo={rotuloTempo}
            comEspera={comEspera}
            aberto={corresponde(linha)}
            celular={celular}
            onAlternar={() => {
              definirAberto((atual) =>
                atual?.chave === linha.chave && (atual.estavel ? linha.estavel : atual.navio === linha.navio)
                  ? null
                  : { chave: linha.chave, navio: linha.navio, estavel: linha.estavel },
              );
            }}
            onFechar={() => {
              definirAberto(null);
            }}
          />
        ))}
      </ul>
    </div>
  );
}
