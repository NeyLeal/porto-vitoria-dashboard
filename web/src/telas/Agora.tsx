import type { DadosAgora } from '../dados/tipos';
import { CAMPOS_NAVIOS, Filtros } from '../componentes/Filtros';
import { ICONE_STATUS_BERCO, ROTULO_SITUACAO, ROTULO_STATUS_BERCO, resumirCargas } from '../componentes/rotulos';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, Tabela } from '../componentes/Tabela';
import { filtrarNavios, opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora, formatarPorcentagem, SEM_VALOR } from '../dominio/formato';

interface Props {
  agora: DadosAgora;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

interface CartaoResumoProps {
  rotulo: string;
  valor: number;
  detalhe?: string;
}

function CartaoResumo({ rotulo, valor, detalhe }: CartaoResumoProps) {
  return (
    <li className="cartao-resumo">
      <span className="cartao-valor">{valor}</span>
      <span className="cartao-rotulo">{rotulo}</span>
      {detalhe !== undefined && <span className="cartao-detalhe">{detalhe}</span>}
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
            'Progresso',
            'Previsão',
          ]}
          mensagemVazia="Nenhum navio corresponde aos filtros."
          linhas={navios.map((navio, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              navio.navio ?? SEM_VALOR,
              navio.agencia ?? SEM_VALOR,
              navio.operador ?? SEM_VALOR,
              ROTULO_SITUACAO[navio.situacao],
              navio.terminal ?? SEM_VALOR,
              navio.berco ?? SEM_VALOR,
              resumirCargas(navio.cargas),
              formatarPorcentagem(navio.progresso_pct),
              formatarDataHora(navio.situacao === 'esperado' ? navio.eta : navio.saida_prevista),
            ],
          }))}
        />
      </section>

      <ul className="cartoes" aria-label="Resumo da situação atual">
        <CartaoResumo rotulo="Atracados" valor={resumo.atracados} />
        <CartaoResumo rotulo="Na barra" valor={resumo.na_barra} />
        <CartaoResumo rotulo="Esperados" valor={resumo.esperados} />
        <CartaoResumo
          rotulo="Berços livres"
          valor={resumo.bercos_disponiveis}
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
                  <span aria-hidden="true">{ICONE_STATUS_BERCO[berco.status]} </span>
                  {ROTULO_STATUS_BERCO[berco.status]}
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
