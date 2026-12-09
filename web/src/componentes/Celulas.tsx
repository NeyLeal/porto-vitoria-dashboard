import { formatarPorcentagem, SEM_VALOR } from '../dominio/formato';

export type TomEtiqueta = 'azul' | 'amarelo' | 'verde' | 'cinza' | 'roxo';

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
  sentido: string | null;
}

export function Situacao({ texto, tom, sentido }: PropsSituacao) {
  return (
    <span className="situacao">
      <Etiqueta texto={texto} tom={tom} />
      {sentido !== null && <span className="situacao-sentido">{sentido}</span>}
    </span>
  );
}

interface PropsProgresso {
  valor: number | null;
}

export function Progresso({ valor }: PropsProgresso) {
  if (valor === null) {
    return (
      <span className="progresso">
        <span className="progresso-texto">{SEM_VALOR}</span>
      </span>
    );
  }
  const limitado = Math.min(100, Math.max(0, valor));
  return (
    <span className="progresso">
      <progress className="progresso-barra" max={100} value={limitado} aria-label="Progresso" />
      <span className="progresso-texto">{formatarPorcentagem(valor)}</span>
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
