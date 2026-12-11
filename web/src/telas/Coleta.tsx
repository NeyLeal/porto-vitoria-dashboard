import { useCallback, useEffect, useState } from 'react';
import type { ClienteApi } from '../dados/cliente';
import { ErroDados } from '../dados/erros';
import type { Saude } from '../dados/tipos';
import { usePeriodico } from '../dados/usePeriodico';
import { Etiqueta } from '../componentes/Celulas';
import { Carregando, ErroComRepeticao } from '../componentes/Estados';
import { Tabela } from '../componentes/Tabela';
import { textoMotivo } from '../dominio/atualizacao';
import { formatarDataHora, SEM_VALOR } from '../dominio/formato';
import {
  filtrarFalhas,
  formatarCartoes,
  formatarOcultadas,
  formatarSegundos,
  ORDEM_RESULTADOS,
  ROTULO_RESULTADO_EXECUCAO,
  rotuloEtapa,
  TOM_RESULTADO_EXECUCAO,
} from '../dominio/saude';

interface Props {
  cliente: ClienteApi;
  onRestrito: () => void;
}

export const MENSAGEM_COLETA_RESTRITA = 'Acesso restrito.';

function Cartao({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <li className="cartao-resumo">
      <span className="cartao-texto">
        <span className="cartao-valor cartao-valor-saude">{valor}</span>
        <span className="cartao-rotulo">{rotulo}</span>
      </span>
    </li>
  );
}

function Conteudo({ saude }: { saude: Saude }) {
  const [soFalhas, definirSoFalhas] = useState(false);
  const execucoes = filtrarFalhas(saude.execucoes, soFalhas);
  return (
    <>
      <ul className="cartoes" aria-label="Situação da coleta">
        <Cartao rotulo="Última execução" valor={formatarDataHora(saude.ultima_execucao)} />
        <Cartao rotulo="Última leitura boa" valor={formatarDataHora(saude.ultima_leitura_boa)} />
        <Cartao rotulo="Falhas seguidas" valor={String(saude.falhas_seguidas)} />
        <Cartao rotulo="Login bloqueado até" valor={formatarDataHora(saude.login_bloqueado_ate)} />
        <Cartao rotulo="Sessão do SCE" valor={saude.sessao_sce ? 'Sim' : 'Não'} />
      </ul>

      <section aria-labelledby="titulo-resultados-24h">
        <h3 id="titulo-resultados-24h">Últimas 24 horas</h3>
        <ul className="lista-contagem" aria-label="Execuções por resultado nas últimas 24 horas">
          {ORDEM_RESULTADOS.map((resultado) => (
            <li key={resultado}>
              <Etiqueta texto={ROTULO_RESULTADO_EXECUCAO[resultado]} tom={TOM_RESULTADO_EXECUCAO[resultado]} />{' '}
              <span className="lista-contagem-valor">{saude.contagem_24h[resultado]}</span>
            </li>
          ))}
        </ul>
        {saude.motivos_24h.length === 0 ? (
          <p className="contagem">Nenhum motivo de falha nas últimas 24 horas.</p>
        ) : (
          <ul className="lista-motivos" aria-label="Motivos de falha nas últimas 24 horas">
            {saude.motivos_24h.map((item) => (
              <li key={item.motivo}>
                {textoMotivo(item.motivo)}: <strong>{item.total}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-execucoes">
        <h3 id="titulo-execucoes">Execuções</h3>
        <form className="filtros" aria-label="Filtro das execuções" onSubmit={(evento) => { evento.preventDefault(); }}>
          <label className="filtro-caixa">
            <input
              type="checkbox"
              checked={soFalhas}
              onChange={(evento) => {
                definirSoFalhas(evento.target.checked);
              }}
            />
            Só falhas
          </label>
        </form>
        {saude.execucoes_ocultas > 0 && (
          <p className="contagem">{formatarOcultadas(saude.execucoes_ocultas)}</p>
        )}
        <p role="status" className="contagem">
          {execucoes.length} {execucoes.length === 1 ? 'execução' : 'execuções'}
        </p>
        <Tabela
          legenda="Execuções da coleta"
          colunas={['Hora', 'Resultado', 'Motivo', 'Etapa', 'Tempo (s)', 'Requisições', 'Cartões', 'Viagens lidas', 'Mudanças']}
          mensagemVazia={soFalhas ? 'Nenhuma falha entre as execuções.' : 'Nenhuma execução registrada.'}
          linhas={execucoes.map((execucao) => ({
            chave: execucao.id,
            celulas: [
              formatarDataHora(execucao.inicio),
              <Etiqueta
                texto={ROTULO_RESULTADO_EXECUCAO[execucao.resultado]}
                tom={TOM_RESULTADO_EXECUCAO[execucao.resultado]}
              />,
              execucao.motivo === null ? SEM_VALOR : textoMotivo(execucao.motivo),
              rotuloEtapa(execucao.etapa),
              formatarSegundos(execucao.ms),
              execucao.requisicoes,
              formatarCartoes(execucao.cartoes),
              execucao.viagens_lidas,
              execucao.mudancas,
            ],
          }))}
        />
      </section>
    </>
  );
}

export function Coleta({ cliente, onRestrito }: Props) {
  const carregar = useCallback((sinal: AbortSignal) => cliente.saude(sinal), [cliente]);
  const { dados, erro, carregando, recarregar } = usePeriodico(carregar);
  const restrito = erro instanceof ErroDados && erro.status === 403;

  useEffect(() => {
    if (restrito) {
      onRestrito();
    }
  }, [restrito, onRestrito]);

  return (
    <section aria-labelledby="titulo-coleta">
      <h2 id="titulo-coleta">Coleta</h2>
      {restrito && (
        <p role="alert" className="estado estado-erro">
          {MENSAGEM_COLETA_RESTRITA}
        </p>
      )}
      {!restrito && dados === null && erro === null && carregando && <Carregando mensagem="Carregando a saúde da coleta…" />}
      {!restrito && dados === null && erro !== null && (
        <ErroComRepeticao mensagem="Não foi possível carregar a saúde da coleta." onRepetir={recarregar} />
      )}
      {!restrito && dados !== null && (
        <>
          {erro !== null && (
            <ErroComRepeticao
              mensagem={`Não foi possível atualizar; mostrando a leitura de ${formatarDataHora(dados.agora)}.`}
              onRepetir={recarregar}
            />
          )}
          <Conteudo saude={dados} />
        </>
      )}
    </section>
  );
}
