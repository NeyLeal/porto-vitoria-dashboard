import { formatarPorcentagem, SEM_VALOR } from '../dominio/formato';
import type { Movimentacao } from '../dados/tipos';
import {
  concluida,
  porcentagemDe,
  temQuantidades,
  textoAcessivel,
  textoDaCarga,
  partesMovimentado,
  textoRestante,
} from '../dominio/movimentacao';
import { IconeVisto } from './Icones';
import { ROTULO_SENTIDO, TOM_SENTIDO, type Sentido } from './rotulos';

export type TomEtiqueta = 'azul' | 'amarelo' | 'verde' | 'cinza' | 'roxo' | 'verde-agua' | 'pessego';

interface PropsEtiqueta {
  texto: string;
  tom: TomEtiqueta;
  icone?: string;
}

export function Etiqueta({ texto, tom, icone }: PropsEtiqueta) {
  return (
    <span className={`etiqueta etiqueta-${tom}`}>
      {icone !== undefined && <span aria-hidden="true">{icone} </span>}
      {texto}
    </span>
  );
}

interface PropsSituacao {
  texto: string;
  tom: TomEtiqueta;
  sentidos: readonly Sentido[];
}

export function Situacao({ texto, tom, sentidos }: PropsSituacao) {
  return (
    <span className="situacao">
      <Etiqueta texto={texto} tom={tom} />
      {sentidos.length > 0 && (
        <span className="situacao-sentidos">
          {sentidos.map((sentido) => (
            <Etiqueta key={sentido} texto={ROTULO_SENTIDO[sentido]} tom={TOM_SENTIDO[sentido]} />
          ))}
        </span>
      )}
    </span>
  );
}

interface PropsProgresso {
  valor: number | null;
  movimentacao?: Movimentacao | null;
}

function Quantidades({ movimentacao }: { movimentacao: Movimentacao }) {
  const cargas = movimentacao.cargas;
  const partes = partesMovimentado(movimentacao);
  return (
    <>
      <span className="progresso-linha">
        <strong className="progresso-movimentado">{partes.movimentado}</strong>
        {partes.restoDoTexto}
      </span>
      {concluida(movimentacao) ? (
        <span className="progresso-linha progresso-concluido">
          <IconeVisto className="progresso-visto" />
          Concluído
        </span>
      ) : (
        <span className="progresso-linha">{textoRestante(movimentacao)}</span>
      )}
      {cargas.length > 1 && (
        <details className="progresso-cargas">
          <summary>{cargas.length} cargas</summary>
          <ul>
            {cargas.map((carga, indice) => {
              const linha = textoDaCarga(carga.mercadoria, { ...carga, unidade: movimentacao.unidade });
              return (
                <li key={`${carga.mercadoria}-${String(indice)}`} title={linha}>
                  {linha}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </>
  );
}

export function Progresso({ valor, movimentacao }: PropsProgresso) {
  const detalhada = temQuantidades(movimentacao) ? movimentacao : null;
  const porcentagem = detalhada === null ? valor : porcentagemDe(detalhada, valor);
  if (porcentagem === null) {
    return (
      <span className="progresso">
        <span className="progresso-texto">{SEM_VALOR}</span>
      </span>
    );
  }
  const limitado = Math.min(100, Math.max(0, porcentagem));
  const barra = (
    <span className="progresso">
      <progress
        className="progresso-barra"
        max={100}
        value={limitado}
        aria-label="Progresso"
        aria-valuetext={detalhada === null ? undefined : textoAcessivel(detalhada, porcentagem)}
      />
      <span className="progresso-texto">{formatarPorcentagem(porcentagem)}</span>
    </span>
  );
  if (detalhada === null) {
    return barra;
  }
  return (
    <span className="progresso-celula">
      {barra}
      <Quantidades movimentacao={detalhada} />
    </span>
  );
}

interface PropsTextoLongo {
  texto: string | null;
}

export function TextoLongo({ texto }: PropsTextoLongo) {
  if (texto === null) {
    return SEM_VALOR;
  }
  return (
    <span className="texto-longo" title={texto}>
      {texto}
    </span>
  );
}
