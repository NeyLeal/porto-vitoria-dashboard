import type { DadosAgora } from '../dados/tipos';
import {
  coletaAtrasada,
  descreverTempoRelativo,
  instanteVerificado,
  minutosDesde,
} from '../dominio/atualizacao';
import { formatarHora } from '../dominio/formato';

interface Props {
  agora: DadosAgora | null;
  agoraMs: number;
  onAtualizar: () => void;
}

export function FaixaAtualizacao({ agora, agoraMs, onAtualizar }: Props) {
  const verificado = agora === null ? null : instanteVerificado(agora);
  const minutos = minutosDesde(verificado, agoraMs);
  const atrasada = coletaAtrasada(minutos);
  return (
    <section className="faixa" aria-label="Atualização dos dados">
      <div className="faixa-texto">
        <p>
          <span role="status" aria-live="polite" aria-atomic="true">
            {verificado === null ? 'Dados ainda não verificados' : `Dados verificados às ${formatarHora(verificado)}`}
            {atrasada && (
              <strong className="faixa-atraso">
                {' '}
                <span aria-hidden="true">⚠</span> Coleta atrasada
              </strong>
            )}
          </span>
          {minutos !== null && <span className="faixa-relativo"> ({descreverTempoRelativo(minutos)})</span>}
        </p>
        {agora !== null && agora.fonte_atualizada_em !== null && (
          <p>Vports atualizou às {formatarHora(agora.fonte_atualizada_em)}</p>
        )}
      </div>
      <button type="button" onClick={onAtualizar}>
        Atualizar agora
      </button>
    </section>
  );
}
