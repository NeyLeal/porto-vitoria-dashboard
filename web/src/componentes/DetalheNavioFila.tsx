import type { NavioFila } from '../dados/tipos';
import { descreverQuantidadeCarga, ROTULO_SENTIDO } from '../dominio/fila';
import { formatarNumero, SEM_VALOR } from '../dominio/formato';
import { Etiqueta } from './Celulas';
import { TOM_SENTIDO } from './rotulos';

function Campo({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div className="campo-detalhe">
      <dt>{rotulo}</dt>
      <dd>{valor ?? SEM_VALOR}</dd>
    </div>
  );
}

export function DetalheNavioFila({ navio }: { navio: NavioFila }) {
  return (
    <article className="detalhe-operacao" aria-label={`Detalhe do navio ${navio.navio}`}>
      <h5>Dados do navio</h5>
      <dl className="campos-detalhe">
        <Campo rotulo="Bandeira" valor={navio.bandeira} />
        <Campo rotulo="Comprimento" valor={navio.comprimento_m === null ? null : `${formatarNumero(navio.comprimento_m)} m`} />
        <Campo rotulo="Calado de chegada" valor={navio.calado_chegada} />
        <Campo rotulo="DUV" valor={navio.duv} />
        <Campo rotulo="Programação" valor={navio.programacao} />
        <Campo rotulo="Berço" valor={navio.berco} />
      </dl>
      <h6>Cargas</h6>
      {navio.cargas.length === 0 ? (
        <p className="detalhe-aviso">Sem cargas informadas.</p>
      ) : (
        <ul className="cargas-detalhe">
          {navio.cargas.map((carga, indice) => (
            <li key={`${carga.mercadoria ?? 'sem'}-${String(indice)}`}>
              {carga.operacao !== null && <Etiqueta texto={ROTULO_SENTIDO[carga.operacao]} tom={TOM_SENTIDO[carga.operacao]} />}
              <span className="carga-texto">
                <strong>{carga.mercadoria ?? 'Sem mercadoria'}</strong>
                {carga.embalagem !== null && ` · ${carga.embalagem}`}
                {descreverQuantidadeCarga(carga) !== null && ` · ${descreverQuantidadeCarga(carga) ?? ''}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
