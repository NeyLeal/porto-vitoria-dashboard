import { formatarPorcentagem, SEM_VALOR } from '../dominio/formato';
import type { Operacao, TipoOperacao } from '../dados/tipos';
import { limitarBarra, semPrevisao, textoAcessivel, textoFaltam, textoRealizado } from '../dominio/quantidades';
import { IconeConteiner, IconeVeiculo, IconeVolume } from './Icones';
import { ROTULO_TIPO } from './rotulos';

export type TomEtiqueta = 'azul' | 'amarelo' | 'verde' | 'cinza' | 'roxo' | 'vermelho' | 'verde-agua' | 'pessego';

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

const ICONE_TIPO = {
  volume: IconeVolume,
  conteiner: IconeConteiner,
  veiculo: IconeVeiculo,
} as const;

export function Tipo({ tipo }: { tipo: TipoOperacao }) {
  const Icone = ICONE_TIPO[tipo];
  return (
    <span className="tipo">
      <Icone className="tipo-icone" />
      {ROTULO_TIPO[tipo]}
    </span>
  );
}

interface PropsBarra {
  percentual: number;
  rotulo: string;
  textoAcessivel: string;
}

export function BarraProgresso({ percentual, rotulo, textoAcessivel: valorTexto }: PropsBarra) {
  return (
    <span className="progresso">
      <progress
        className="progresso-barra"
        max={100}
        value={limitarBarra(percentual)}
        aria-label={rotulo}
        aria-valuetext={valorTexto}
      />
      <span className="progresso-texto">{formatarPorcentagem(percentual)}</span>
    </span>
  );
}

export function ProgressoOperacao({ operacao }: { operacao: Operacao }) {
  const sem = semPrevisao(operacao);
  return (
    <span className="progresso-celula">
      {sem ? (
        <span className="progresso-linha progresso-sem-previsao">Sem previsão</span>
      ) : (
        <BarraProgresso
          percentual={operacao.progresso_pct}
          rotulo={`Progresso, ${ROTULO_TIPO[operacao.tipo]}`}
          textoAcessivel={textoAcessivel(operacao)}
        />
      )}
      <span className="progresso-linha">{textoRealizado(operacao)}</span>
      {!sem && <span className="progresso-linha progresso-faltam">{textoFaltam(operacao)}</span>}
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
