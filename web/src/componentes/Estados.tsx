interface PropsCarregando {
  mensagem?: string;
}

export function Carregando({ mensagem = 'Carregando dados…' }: PropsCarregando) {
  return (
    <p role="status" className="estado">
      {mensagem}
    </p>
  );
}

interface PropsVazio {
  titulo: string;
  detalhe?: string;
}

export function Vazio({ titulo, detalhe }: PropsVazio) {
  return (
    <div role="status" className="estado estado-vazio">
      <p className="estado-titulo">{titulo}</p>
      {detalhe !== undefined && <p>{detalhe}</p>}
    </div>
  );
}

interface PropsErro {
  mensagem: string;
  onRepetir: () => void;
  detalhe?: string;
}

export function ErroComRepeticao({ mensagem, onRepetir, detalhe }: PropsErro) {
  return (
    <div role="alert" className="estado estado-erro">
      <p className="estado-titulo">{mensagem}</p>
      {detalhe !== undefined && <p>{detalhe}</p>}
      <button type="button" onClick={onRepetir}>
        Tentar de novo
      </button>
    </div>
  );
}
