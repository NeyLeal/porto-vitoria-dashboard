import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { normalizarTexto } from '../dominio/texto';
import { IconeSeta } from './Icones';

export interface OpcaoLista {
  valor: string;
  rotulo: string;
}

interface Props {
  rotulo: string;
  valor: string;
  opcoes: readonly OpcaoLista[];
  onMudar: (valor: string) => void;
}

interface Visiveis {
  fixas: OpcaoLista[];
  itens: OpcaoLista[];
}

function visiveis(opcoes: readonly OpcaoLista[], busca: string): Visiveis {
  const alvo = normalizarTexto(busca);
  return {
    fixas: opcoes.filter((opcao) => opcao.valor === ''),
    itens: opcoes.filter((opcao) => opcao.valor !== '' && (alvo === '' || normalizarTexto(opcao.rotulo).includes(alvo))),
  };
}

function indiceInicial(lista: Visiveis, valor: string): number {
  const todas = [...lista.fixas, ...lista.itens];
  const selecionada = todas.findIndex((opcao) => opcao.valor === valor);
  if (selecionada >= 0) {
    return selecionada;
  }
  return lista.fixas.length > 0 && lista.itens.length > 0 ? lista.fixas.length : 0;
}

export function ListaSuspensa({ rotulo, valor, opcoes, onMudar }: Props) {
  const base = useId();
  const idBotao = `${base}-botao`;
  const idRotulo = `${base}-rotulo`;
  const idLista = `${base}-lista`;
  const idPesquisa = `${base}-pesquisa`;
  const [aberta, definirAberta] = useState(false);
  const [busca, definirBusca] = useState('');
  const [ativa, definirAtiva] = useState(0);
  const botao = useRef<HTMLButtonElement>(null);
  const pesquisa = useRef<HTMLInputElement>(null);

  const lista = visiveis(opcoes, busca);
  const navegaveis = [...lista.fixas, ...lista.itens];
  const atual = opcoes.find((opcao) => opcao.valor === valor) ?? opcoes[0];

  useEffect(() => {
    if (aberta) {
      pesquisa.current?.focus();
    }
  }, [aberta]);

  useEffect(() => {
    if (aberta) {
      document.getElementById(`${base}-opcao-${String(ativa)}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [aberta, ativa, base]);

  const abrir = (): void => {
    definirBusca('');
    definirAtiva(indiceInicial(visiveis(opcoes, ''), valor));
    definirAberta(true);
  };

  const fechar = (devolverFoco: boolean): void => {
    definirAberta(false);
    if (devolverFoco) {
      botao.current?.focus();
    }
  };

  const escolher = (opcao: OpcaoLista): void => {
    onMudar(opcao.valor);
    fechar(true);
  };

  const aoSairDoConjunto = (evento: FocusEvent<HTMLDivElement>): void => {
    if (!evento.currentTarget.contains(evento.relatedTarget)) {
      definirAberta(false);
    }
  };

  const aoTeclarNoBotao = (evento: KeyboardEvent<HTMLButtonElement>): void => {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      if (!aberta) {
        abrir();
      }
    }
  };

  const aoTeclarNaPesquisa = (evento: KeyboardEvent<HTMLInputElement>): void => {
    const ultimo = navegaveis.length - 1;
    switch (evento.key) {
      case 'ArrowDown':
        evento.preventDefault();
        definirAtiva((indice) => (indice >= ultimo ? 0 : indice + 1));
        break;
      case 'ArrowUp':
        evento.preventDefault();
        definirAtiva((indice) => (indice <= 0 ? Math.max(ultimo, 0) : indice - 1));
        break;
      case 'Home':
        evento.preventDefault();
        definirAtiva(0);
        break;
      case 'End':
        evento.preventDefault();
        definirAtiva(Math.max(ultimo, 0));
        break;
      case 'Enter': {
        evento.preventDefault();
        const opcao = navegaveis[ativa];
        if (opcao !== undefined) {
          escolher(opcao);
        }
        break;
      }
      case 'Escape':
        evento.preventDefault();
        evento.stopPropagation();
        fechar(true);
        break;
      default:
        break;
    }
  };

  const idOpcao = (indice: number): string => `${base}-opcao-${String(indice)}`;
  const mostrarSemResultado = busca !== '' && lista.itens.length === 0;

  return (
    <div className="campo lista-suspensa" onBlur={aoSairDoConjunto}>
      <label id={idRotulo} htmlFor={idBotao}>
        {rotulo}
      </label>
      <button
        ref={botao}
        id={idBotao}
        type="button"
        className="lista-botao"
        aria-haspopup="listbox"
        aria-expanded={aberta}
        aria-controls={aberta ? idLista : undefined}
        aria-labelledby={`${idRotulo} ${idBotao}`}
        onClick={() => {
          if (aberta) {
            fechar(false);
          } else {
            abrir();
          }
        }}
        onKeyDown={aoTeclarNoBotao}
      >
        <span className="lista-valor">{atual?.rotulo ?? ''}</span>
        <IconeSeta className="lista-seta" />
      </button>
      {aberta && (
        <div className="lista-painel">
          <input
            ref={pesquisa}
            id={idPesquisa}
            type="text"
            role="combobox"
            className="lista-pesquisa"
            autoComplete="off"
            maxLength={100}
            placeholder="Pesquisar"
            aria-label={`Pesquisar em ${rotulo}`}
            aria-expanded={true}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={navegaveis[ativa] === undefined ? undefined : idOpcao(ativa)}
            value={busca}
            onChange={(evento) => {
              const proxima = evento.target.value;
              definirBusca(proxima);
              definirAtiva(indiceInicial(visiveis(opcoes, proxima), '\u0000'));
            }}
            onKeyDown={aoTeclarNaPesquisa}
          />
          <ul
            id={idLista}
            role="listbox"
            aria-label={rotulo}
            className="lista-opcoes"
            onMouseDown={(evento) => {
              evento.preventDefault();
            }}
          >
            {navegaveis.map((opcao, indice) => (
              <li
                key={opcao.valor}
                id={idOpcao(indice)}
                role="option"
                tabIndex={-1}
                aria-selected={opcao.valor === valor}
                className={indice === ativa ? 'lista-opcao lista-opcao-ativa' : 'lista-opcao'}
                onClick={() => {
                  escolher(opcao);
                }}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter' || evento.key === ' ') {
                    evento.preventDefault();
                    escolher(opcao);
                  }
                }}
                onMouseMove={() => {
                  definirAtiva(indice);
                }}
              >
                {opcao.rotulo}
              </li>
            ))}
          </ul>
          {mostrarSemResultado && (
            <p role="status" className="lista-vazia">
              Nenhum resultado para “{busca}”.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
