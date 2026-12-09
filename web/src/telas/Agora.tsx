import type { ReactNode } from 'react';
import type { DadosAgora } from '../dados/tipos';
import { CAMPOS_NAVIOS, Filtros } from '../componentes/Filtros';
import { Etiqueta, Progresso, Situacao, TextoLongo } from '../componentes/Celulas';
import { IconeAncora, IconeOnda, IconeRelogio, IconeVisto } from '../componentes/Icones';
import {
  ICONE_STATUS_BERCO,
  ROTULO_SITUACAO,
  ROTULO_STATUS_BERCO,
  TOM_SITUACAO,
  TOM_STATUS_BERCO,
  listarSentidos,
  resumirCargas,
} from '../componentes/rotulos';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, COLUNA_PROGRESSO, Tabela, numerica } from '../componentes/Tabela';
import { filtrarNavios, opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora, SEM_VALOR } from '../dominio/formato';

interface Props {
  agora: DadosAgora;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

interface CartaoResumoProps {
  rotulo: string;
  valor: number;
  icone: ReactNode;
  detalhe?: string;
}

function CartaoResumo({ rotulo, valor, icone, detalhe }: CartaoResumoProps) {
  return (
    <li className="cartao-resumo">
      <span className="cartao-icone">{icone}</span>
      <span className="cartao-texto">
        <span className="cartao-valor">{valor}</span>
        <span className="cartao-rotulo">{rotulo}</span>
        {detalhe !== undefined && <span className="cartao-detalhe">{detalhe}</span>}
      </span>
    </li>
  );
}

export function Agora({ agora, filtros, onFiltros }: Props) {
  const { resumo } = agora;
  const naoDisponiveis = resumo.bercos_manutencao + resumo.bercos_indisponiveis;
  const opcoes = opcoesDeFiltro(agora.navios);
  const navios = filtrarNavios(agora.navios, filtros);
  return (
    <section aria-labelledby="titulo-agora">
      <h2 id="titulo-agora">Agora</h2>

      <section aria-labelledby="titulo-navios">
        <h3 id="titulo-navios">Navios</h3>
        <Filtros filtros={filtros} opcoes={opcoes} campos={CAMPOS_NAVIOS} onMudar={onFiltros} />
        <p role="status" className="contagem">
          {navios.length} {navios.length === 1 ? 'navio' : 'navios'} na lista
        </p>
        <Tabela
          legenda="Navios por situação"
          colunas={[
            'Navio',
            COLUNA_AGENCIA,
            COLUNA_OPERADOR,
            'Situação',
            'Terminal',
            'Berço',
            'Carga',
            COLUNA_PROGRESSO,
            numerica('Previsão'),
          ]}
          mensagemVazia="Nenhum navio corresponde aos filtros."
          linhas={navios.map((navio, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              <TextoLongo texto={navio.navio} />,
              <TextoLongo texto={navio.agencia} />,
              <TextoLongo texto={navio.operador} />,
              <Situacao
                texto={ROTULO_SITUACAO[navio.situacao]}
                tom={TOM_SITUACAO[navio.situacao]}
                sentidos={listarSentidos(navio.cargas)}
              />,
              navio.terminal ?? SEM_VALOR,
              navio.berco ?? SEM_VALOR,
              <TextoLongo texto={resumirCargas(navio.cargas)} />,
              <Progresso valor={navio.progresso_pct} movimentacao={navio.movimentacao} />,
              formatarDataHora(navio.situacao === 'esperado' ? navio.eta : navio.saida_prevista),
            ],
          }))}
        />
      </section>

      <ul className="cartoes" aria-label="Resumo da situação atual">
        <CartaoResumo rotulo="Atracados" valor={resumo.atracados} icone={<IconeAncora />} />
        <CartaoResumo rotulo="Na barra" valor={resumo.na_barra} icone={<IconeOnda />} />
        <CartaoResumo rotulo="Esperados" valor={resumo.esperados} icone={<IconeRelogio />} />
        <CartaoResumo
          rotulo="Berços livres"
          valor={resumo.bercos_disponiveis}
          icone={<IconeVisto />}
          detalhe={naoDisponiveis > 0 ? `${String(naoDisponiveis)} fora de operação` : undefined}
        />
      </ul>

      <section aria-labelledby="titulo-bercos">
        <h3 id="titulo-bercos">Berços</h3>
        {agora.bercos.length === 0 ? (
          <p>Nenhum berço informado na última coleta.</p>
        ) : (
          <ul className="bercos">
            {agora.bercos.map((berco) => (
              <li key={berco.codigo} className={`berco berco-${berco.status}`}>
                <span className="berco-codigo">{berco.codigo}</span>
                <span className="berco-status">
                  <Etiqueta
                    texto={ROTULO_STATUS_BERCO[berco.status]}
                    tom={TOM_STATUS_BERCO[berco.status]}
                    icone={ICONE_STATUS_BERCO[berco.status]}
                  />
                </span>
                {berco.terminal !== null && <span className="berco-detalhe">{berco.terminal}</span>}
                {berco.navio !== null && <span className="berco-detalhe">{berco.navio}</span>}
                {berco.motivo !== null && <span className="berco-detalhe">{berco.motivo}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
