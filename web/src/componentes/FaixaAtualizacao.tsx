import { useEffect, useRef } from 'react';
import type { DadosAgora } from '../dados/tipos';
import {
  descreverTempoRelativo,
  minutosDesde,
  textoFalhasSeguidas,
  textoMotivo,
  TITULO_BOTAO_ATUALIZAR,
} from '../dominio/atualizacao';
import { formatarHora } from '../dominio/formato';

interface Props {
  dados: DadosAgora | null;
  agoraMs: number;
  atualizando: boolean;
  retorno: string | null;
  onAtualizar: () => void;
}

export function FaixaAtualizacao({ dados, agoraMs, atualizando, retorno, onAtualizar }: Props) {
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

  const minutos = minutosDesde(dados?.lido_em ?? null, agoraMs);
  const relativo = minutos === null ? null : descreverTempoRelativo(minutos);
  return (
    <section className="faixa" aria-label="Atualização dos dados">
      <div className="faixa-texto">
        <p>
          <span role="status" aria-live="polite" aria-atomic="true">
            {dados === null ? 'SCE ainda não lido' : `SCE lido às ${formatarHora(dados.lido_em)}`}
          </span>
          {relativo !== null && <span className="faixa-relativo"> ({relativo})</span>}
          {dados !== null && dados.verificado_em !== null && (
            <small className="faixa-verificado"> · verificado às {formatarHora(dados.verificado_em)}</small>
          )}
        </p>
        {dados !== null && dados.fonte !== 'ok' && (
          <p className="faixa-aviso">
            <span role="status">
              <span aria-hidden="true">⚠</span> A leitura do SCE não foi atualizada: {textoMotivo(dados.motivo)}
              {textoFalhasSeguidas(dados.falhas_seguidas)}.
            </span>
            {relativo !== null && <span> Última leitura boa {relativo}.</span>}
          </p>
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
          {atualizando ? 'Atualizando…' : 'Atualizar'}
        </button>
        <span className="faixa-retorno" role="status" aria-live="polite" aria-atomic="true">
          {retorno}
        </span>
      </div>
    </section>
  );
}
