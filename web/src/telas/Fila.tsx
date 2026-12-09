import type { DadosAgora } from '../dados/tipos';
import { CAMPOS_EMPRESA, Filtros } from '../componentes/Filtros';
import { TextoLongo } from '../componentes/Celulas';
import { COLUNA_AGENCIA, COLUNA_OPERADOR, Tabela, numerica } from '../componentes/Tabela';
import { resumirCargas } from '../componentes/rotulos';
import { chegadasProximos7Dias, naBarraComEspera } from '../dominio/fila';
import { filtrarPorEmpresa, opcoesDeFiltro, type Filtros as EstadoFiltros } from '../dominio/filtros';
import { formatarDataHora, formatarHoras, SEM_VALOR } from '../dominio/formato';

interface Props {
  agora: DadosAgora;
  agoraMs: number;
  filtros: EstadoFiltros;
  onFiltros: (filtros: EstadoFiltros) => void;
}

export function Fila({ agora, agoraMs, filtros, onFiltros }: Props) {
  const opcoes = opcoesDeFiltro(agora.navios);
  const navios = filtrarPorEmpresa(agora.navios, filtros.empresa);
  const naBarra = naBarraComEspera(navios, agoraMs);
  const chegadas = chegadasProximos7Dias(navios, agoraMs);
  return (
    <section aria-labelledby="titulo-fila">
      <h2 id="titulo-fila">Fila</h2>
      <Filtros filtros={filtros} opcoes={opcoes} campos={CAMPOS_EMPRESA} onMudar={onFiltros} />
      <section aria-labelledby="titulo-na-barra">
        <h3 id="titulo-na-barra">Na barra, aguardando atracação</h3>
        <Tabela
          legenda="Navios na barra com horas de espera"
          colunas={['Navio', COLUNA_AGENCIA, COLUNA_OPERADOR, numerica('Chegou à barra'), numerica('Espera'), 'Terminal', 'Carga']}
          mensagemVazia="Nenhum navio na barra agora."
          linhas={naBarra.map(({ navio, horasEspera }, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              <TextoLongo texto={navio.navio} />,
              <TextoLongo texto={navio.agencia} />,
              <TextoLongo texto={navio.operador} />,
              formatarDataHora(navio.chegada_barra),
              formatarHoras(horasEspera),
              navio.terminal ?? SEM_VALOR,
              <TextoLongo texto={resumirCargas(navio.cargas)} />,
            ],
          }))}
        />
      </section>
      <section aria-labelledby="titulo-chegadas">
        <h3 id="titulo-chegadas">Chegadas previstas nos próximos 7 dias</h3>
        <Tabela
          legenda="Navios esperados nos próximos 7 dias"
          colunas={['Navio', COLUNA_AGENCIA, COLUNA_OPERADOR, numerica('Chegada prevista'), 'Terminal', 'Carga']}
          mensagemVazia="Nenhuma chegada prevista para os próximos 7 dias."
          linhas={chegadas.map((navio, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              <TextoLongo texto={navio.navio} />,
              <TextoLongo texto={navio.agencia} />,
              <TextoLongo texto={navio.operador} />,
              formatarDataHora(navio.eta),
              navio.terminal ?? SEM_VALOR,
              <TextoLongo texto={resumirCargas(navio.cargas)} />,
            ],
          }))}
        />
      </section>
    </section>
  );
}
