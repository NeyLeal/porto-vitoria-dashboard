import type { DadosAgora } from '../dados/tipos';
import { Tabela } from '../componentes/Tabela';
import { resumirCargas } from '../componentes/rotulos';
import { chegadasProximos7Dias, naBarraComEspera } from '../dominio/fila';
import { formatarDataHora, formatarHoras, SEM_VALOR } from '../dominio/formato';

interface Props {
  agora: DadosAgora;
  agoraMs: number;
}

export function Fila({ agora, agoraMs }: Props) {
  const naBarra = naBarraComEspera(agora.navios, agoraMs);
  const chegadas = chegadasProximos7Dias(agora.navios, agoraMs);
  return (
    <section aria-labelledby="titulo-fila">
      <h2 id="titulo-fila">Fila</h2>
      <section aria-labelledby="titulo-na-barra">
        <h3 id="titulo-na-barra">Na barra, aguardando atracação</h3>
        <Tabela
          legenda="Navios na barra com horas de espera"
          colunas={['Navio', 'Chegou à barra', 'Espera', 'Terminal', 'Carga']}
          mensagemVazia="Nenhum navio na barra agora."
          linhas={naBarra.map(({ navio, horasEspera }, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              navio.navio ?? SEM_VALOR,
              formatarDataHora(navio.chegada_barra),
              formatarHoras(horasEspera),
              navio.terminal ?? SEM_VALOR,
              resumirCargas(navio.cargas),
            ],
          }))}
        />
      </section>
      <section aria-labelledby="titulo-chegadas">
        <h3 id="titulo-chegadas">Chegadas previstas nos próximos 7 dias</h3>
        <Tabela
          legenda="Navios esperados nos próximos 7 dias"
          colunas={['Navio', 'Chegada prevista', 'Terminal', 'Carga']}
          mensagemVazia="Nenhuma chegada prevista para os próximos 7 dias."
          linhas={chegadas.map((navio, indice) => ({
            chave: `${navio.duv ?? 'sem-duv'}-${String(indice)}`,
            celulas: [
              navio.navio ?? SEM_VALOR,
              formatarDataHora(navio.eta),
              navio.terminal ?? SEM_VALOR,
              resumirCargas(navio.cargas),
            ],
          }))}
        />
      </section>
    </section>
  );
}
