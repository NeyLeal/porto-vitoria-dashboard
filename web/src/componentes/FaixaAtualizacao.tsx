import { useEffect, useRef } from 'react';
import type { DadosAgora } from '../dados/tipos';
import {
  coletaAtrasada,
  descreverTempoRelativo,
  instanteVerificado,
  minutosDesde,
  TITULO_BOTAO_ATUALIZAR,
} from '../dominio/atualizacao';
import { formatarHora } from '../dominio/formato';

interface Props {
  agora: DadosAgora | null;
  agoraMs: number;
  atualizando: boolean;
  retorno: string | null;
  onAtualizar: () => void;
}

export function FaixaAtualizacao({ agora, agoraMs, atualizando, retorno, onAtualizar }: Props) {
  const botao = useRef<HTMLButtonElement>(null);
  const tinhaFoco = useRef(false);

  useEffect(() => {
    if (!atualizando && tinhaFoco.current) {
      tinhaFoco.current = false;
      if (document.activeElement === document.body) {
        botao.current?.focus();
      }
    }
  }, [atualizando]);

  const aoClicar = (): void => {
    tinhaFoco.current = document.activeElement === botao.current;
    onAtualizar();
  };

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
      <div className="faixa-acao">
        <button
          ref={botao}
          type="button"
          className="faixa-botao"
          disabled={atualizando}
          aria-busy={atualizando}
          title={TITULO_BOTAO_ATUALIZAR}
          onClick={aoClicar}
        >
          {atualizando && <span className="girando" aria-hidden="true" />}
          {atualizando ? 'Atualizando…' : 'Atualizar agora'}
        </button>
        <span className="faixa-retorno" role="status" aria-live="polite" aria-atomic="true">
          {retorno}
        </span>
      </div>
    </section>
  );
}
