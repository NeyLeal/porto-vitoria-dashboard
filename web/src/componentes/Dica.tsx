import { useId, useState, type KeyboardEvent } from 'react';

interface Props {
  rotulo: string;
  texto: string;
}

export function Dica({ rotulo, texto }: Props) {
  const identificador = useId();
  const [aberta, definirAberta] = useState(false);
  const aoTeclar = (evento: KeyboardEvent<HTMLButtonElement>): void => {
    if (evento.key === 'Escape') {
      definirAberta(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="dica"
        aria-label={`O que é ${rotulo}`}
        aria-describedby={identificador}
        aria-expanded={aberta}
        onClick={() => {
          definirAberta((atual) => !atual);
        }}
        onBlur={() => {
          definirAberta(false);
        }}
        onKeyDown={aoTeclar}
      >
        <span aria-hidden="true">?</span>
      </button>
      <span id={identificador} className={aberta ? 'dica-texto dica-aberta' : 'dica-texto'}>
        {texto}
      </span>
    </>
  );
}
