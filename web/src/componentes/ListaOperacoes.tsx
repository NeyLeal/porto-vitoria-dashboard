import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Operacao } from '../dados/tipos';
import type { GrupoNavio } from '../dominio/operacoes';
import { formatarData, SEM_VALOR } from '../dominio/formato';
import { Etiqueta, ProgressoOperacao, TextoLongo, Tipo } from './Celulas';
import { DetalheDaOperacao } from './DetalheOperacao';
import { IconeSeta } from './Icones';
import { ROTULO_SITUACAO, TOM_SITUACAO } from './rotulos';
import { useCelular } from './useCelular';

interface PropsLista {
  grupos: readonly GrupoNavio[];
  mensagemVazia: string;
}

const COLUNAS = ['Navio', 'Terminal e berço', 'Produto', 'Operador', 'Tipo', 'Progresso', 'Início', 'Última requisição'];

function Celula({ rotulo, classe, children }: { rotulo: string; classe?: string; children: ReactNode }) {
  return (
    <div className={classe === undefined ? 'celula' : `celula ${classe}`}>
      <span className="rotulo-celula">{rotulo}</span>
      <span className="valor-celula">{children}</span>
    </div>
  );
}

function terminalEBerco(operacao: Operacao): string {
  const partes = [operacao.terminal, operacao.berco === null ? null : `berço ${operacao.berco}`].filter(
    (parte) => parte !== null,
  );
  return partes.length === 0 ? SEM_VALOR : partes.join(' · ');
}

function formatarInicio(inicio: string | null): string {
  return inicio === null ? SEM_VALOR : formatarData(inicio);
}

interface PropsGrupo {
  grupo: GrupoNavio;
  aberto: boolean;
  celular: boolean;
  onAlternar: () => void;
  onFechar: () => void;
}

const SELETOR_FOCAVEIS = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function GrupoLinha({ grupo, aberto, celular, onAlternar, onFechar }: PropsGrupo) {
  const base = useId();
  const idDetalhe = `${base}-detalhe`;
  const idTitulo = `${base}-titulo`;
  const botao = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const painel = useRef<HTMLElement>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  const quantidade = grupo.operacoes.length;

  useEffect(() => {
    if (aberto && celular) {
      titulo.current?.focus();
    }
  }, [aberto, celular]);

  useEffect(() => {
    if (!aberto || !celular) {
      return undefined;
    }
    document.body.classList.add('rolagem-travada');
    return () => {
      document.body.classList.remove('rolagem-travada');
    };
  }, [aberto, celular]);


  const fecharComFoco = (): void => {
    onFechar();
    botao.current?.focus();
  };

  useEffect(() => {
    const item = itemRef.current;
    if (!aberto || item === null) {
      return undefined;
    }
    const aoTeclar = (evento: globalThis.KeyboardEvent): void => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        evento.stopPropagation();
        onFechar();
        botao.current?.focus();
        return;
      }
      if (evento.key === 'Tab' && celular && painel.current !== null) {
        const focaveis = [...painel.current.querySelectorAll<HTMLElement>(SELETOR_FOCAVEIS)];
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (primeiro === undefined || ultimo === undefined) {
          return;
        }
        const ativo = document.activeElement;
        if (evento.shiftKey && (ativo === primeiro || ativo === titulo.current)) {
          evento.preventDefault();
          ultimo.focus();
        } else if (!evento.shiftKey && ativo === ultimo) {
          evento.preventDefault();
          primeiro.focus();
        }
      }
    };
    item.addEventListener('keydown', aoTeclar);
    return () => {
      item.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto, celular, onFechar]);

  return (
    <li ref={itemRef} className={aberto ? 'grupo grupo-aberto' : 'grupo'}>
      <div className="grupo-linha">
        {grupo.operacoes.map((operacao, indice) => (
          <div className="op" key={operacao.viagem}>
            {indice === 0 && (
              <div className="celula celula-navio" style={{ gridRow: `span ${String(quantidade)}` }}>
                <button
                  ref={botao}
                  type="button"
                  className="navio-botao"
                  aria-expanded={aberto}
                  aria-controls={idDetalhe}
                  onClick={onAlternar}
                >
                  <IconeSeta className="navio-seta" />
                  <span className="navio-nome">{grupo.navio}</span>
                </button>
                {quantidade > 1 && <span className="navio-operacoes">{quantidade} operações</span>}
              </div>
            )}
            <Celula rotulo="Terminal e berço">{terminalEBerco(operacao)}</Celula>
            <Celula rotulo="Produto">
              <TextoLongo texto={operacao.produto} />
            </Celula>
            <Celula rotulo="Operador">
              <TextoLongo texto={operacao.operador} />
            </Celula>
            <Celula rotulo="Tipo">
              <Tipo tipo={operacao.tipo} />
              <Etiqueta texto={ROTULO_SITUACAO[operacao.situacao]} tom={TOM_SITUACAO[operacao.situacao]} />
            </Celula>
            <Celula rotulo="Progresso" classe="celula-progresso">
              <ProgressoOperacao operacao={operacao} />
            </Celula>
            <Celula rotulo="Início">{formatarInicio(operacao.inicio)}</Celula>
            <Celula rotulo="Última requisição">{operacao.ultima_requisicao ?? SEM_VALOR}</Celula>
          </div>
        ))}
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
            Detalhe de {grupo.navio}
          </h4>
          {grupo.operacoes.map((operacao) => (
            <DetalheDaOperacao key={operacao.viagem} operacao={operacao} />
          ))}
        </section>
      )}
    </li>
  );
}

export function ListaOperacoes({ grupos, mensagemVazia }: PropsLista) {
  const [aberto, definirAberto] = useState<string | null>(null);
  const celular = useCelular();

  if (grupos.length === 0) {
    return <p className="estado estado-vazio">{mensagemVazia}</p>;
  }
  return (
    <div className="lista-operacoes">
      <div className="lista-cabecalho" aria-hidden="true">
        {COLUNAS.map((coluna) => (
          <span key={coluna}>{coluna}</span>
        ))}
      </div>
      <ul className="grupos" aria-label="Operações por navio">
        {grupos.map((grupo) => (
          <GrupoLinha
            key={grupo.chave}
            grupo={grupo}
            aberto={aberto === grupo.chave}
            celular={celular}
            onAlternar={() => {
              definirAberto((atual) => (atual === grupo.chave ? null : grupo.chave));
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
