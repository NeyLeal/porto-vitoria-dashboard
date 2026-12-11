import { useId, useState } from 'react';
import type { Operacao, Porao } from '../dados/tipos';
import { formatarDiaMes, formatarHora, formatarData, formatarPorcentagemPorExtenso, SEM_VALOR } from '../dominio/formato';
import {
  type CelulaTurno,
  type DiaProducao,
  formatarToneladas,
  formatarUnidades,
  percentualPorao,
  textoPorao,
  textoSaldoPorao,
  totalizarPoroes,
  TURNOS,
  ultimosDiasProducao,
} from '../dominio/quantidades';
import { BarraProgresso, TextoLongo } from './Celulas';
import { ROTULO_TIPO } from './rotulos';

function nomeDoPorao(porao: string | null): string {
  return porao === null ? 'sem identificação' : porao;
}

function textoDetalheLido(operacao: Operacao): string {
  return operacao.detalhe_lido_em === null
    ? 'detalhe ainda não lido'
    : `detalhe lido às ${formatarHora(operacao.detalhe_lido_em)}`;
}

function BarraPorao({ porao }: { porao: Porao }) {
  const percentual = percentualPorao(porao);
  const nome = nomeDoPorao(porao.porao);
  return (
    <BarraProgresso
      percentual={percentual}
      rotulo={`Porão ${nome}`}
      textoAcessivel={`${formatarPorcentagemPorExtenso(percentual)}. ${textoPorao(porao)}. ${textoSaldoPorao(porao.saldo_kg)}.`}
    />
  );
}

function Poroes({ poroes }: { poroes: readonly Porao[] }) {
  if (poroes.length === 0) {
    return <p className="detalhe-aviso">Esta operação não tem porões planejados.</p>;
  }
  const total = totalizarPoroes(poroes);
  return (
    <ul className="poroes">
      {poroes.map((porao, indice) => (
        <li key={`${porao.porao ?? 'sem'}-${String(indice)}`} className="porao">
          <span className="porao-nome">
            <strong>Porão {nomeDoPorao(porao.porao)}</strong>
            <TextoLongo texto={[porao.porto_destino, porao.carga].filter((parte) => parte !== null).join(' · ') || null} />
          </span>
          <BarraPorao porao={porao} />
          <span className="porao-quantidades">
            {textoPorao(porao)} · {textoSaldoPorao(porao.saldo_kg)}
          </span>
        </li>
      ))}
      <li className="porao porao-total">
        <span className="porao-nome">
          <strong>Total geral</strong>
        </span>
        <BarraProgresso
          percentual={total.percentual}
          rotulo="Total geral dos porões"
          textoAcessivel={`${formatarPorcentagemPorExtenso(total.percentual)}. ${formatarToneladas(total.conferido_kg)} de ${formatarToneladas(total.planejado_kg)} toneladas. Saldo ${formatarToneladas(Math.max(0, total.saldo_kg))} toneladas.`}
        />
        <span className="porao-quantidades">
          {formatarToneladas(total.conferido_kg)} de {formatarToneladas(total.planejado_kg)} t · saldo{' '}
          {formatarToneladas(Math.max(0, total.saldo_kg))} t
        </span>
      </li>
    </ul>
  );
}

function descreverPorao(porao: string | null, unidades: number | null, kg: number | null): string {
  const quem = porao === null ? 'Sem identificação' : `Porão ${porao}`;
  if (unidades === null && kg === null) {
    return `${quem}: sem produção`;
  }
  return `${quem}: ${formatarUnidades(unidades ?? 0)} un · ${formatarToneladas(kg ?? 0)} t`;
}

function descreverTurno(celula: CelulaTurno): string {
  return celula.porPorao.map((item) => descreverPorao(item.porao, item.unidades, item.kg)).join('; ');
}

interface PropsTurno {
  celula: CelulaTurno;
  rotulo: string;
  selecionado: boolean;
  onSelecionar: (fixar: boolean) => void;
  onLiberar: () => void;
}

function CelulaProducao({ celula, rotulo, selecionado, onSelecionar, onLiberar }: PropsTurno) {
  const identificador = useId();
  return (
    <>
      <button
        type="button"
        className="turno"
        aria-describedby={identificador}
        aria-pressed={selecionado}
        onMouseEnter={() => {
          onSelecionar(false);
        }}
        onMouseLeave={onLiberar}
        onFocus={() => {
          onSelecionar(false);
        }}
        onBlur={onLiberar}
        onClick={() => {
          onSelecionar(true);
        }}
      >
        {celula.semProducao ? (
          <span className="turno-vazio">Sem produção</span>
        ) : (
          <>
            <span>{formatarUnidades(celula.unidades)} un</span>
            <span>{formatarToneladas(celula.kg)} t</span>
          </>
        )}
        <span className="so-leitor">{rotulo}</span>
      </button>
      <span id={identificador} className="so-leitor">
        {descreverTurno(celula)}
      </span>
    </>
  );
}

function GradeProducao({ dias }: { dias: readonly DiaProducao[] }) {
  const [selecao, definirSelecao] = useState<{ chave: string; fixada: boolean } | null>(null);
  let detalhe: string | null = null;
  for (const dia of dias) {
    for (const turno of TURNOS) {
      const celula = dia.turnos[turno];
      if (celula !== undefined && selecao?.chave === `${dia.data}-${turno}`) {
        detalhe = `${formatarDiaMes(dia.data)}, turno ${turno}: ${descreverTurno(celula)}`;
      }
    }
  }
  return (
    <>
      <div className="grade-rolagem">
        <table className="grade-producao">
          <caption className="so-leitor">Produção por dia e turno</caption>
          <thead>
            <tr>
              <th scope="col">Dia</th>
              {TURNOS.map((turno) => (
                <th key={turno} scope="col">
                  {turno}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dias.map((dia) => (
              <tr key={dia.data}>
                <th scope="row">
                  <time dateTime={dia.data} title={formatarData(dia.data)}>
                    {formatarDiaMes(dia.data)}
                  </time>
                </th>
                {TURNOS.map((turno) => {
                  const celula = dia.turnos[turno];
                  const chave = `${dia.data}-${turno}`;
                  return (
                    <td key={turno}>
                      {celula === undefined ? (
                        SEM_VALOR
                      ) : (
                        <CelulaProducao
                          celula={celula}
                          rotulo={`${formatarDiaMes(dia.data)}, turno ${turno}`}
                          selecionado={selecao?.chave === chave && selecao.fixada}
                          onSelecionar={(fixar) => {
                            definirSelecao((atual) =>
                              fixar && atual?.chave === chave && atual.fixada ? null : { chave, fixada: fixar },
                            );
                          }}
                          onLiberar={() => {
                            definirSelecao((atual) => (atual?.fixada === true ? atual : null));
                          }}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detalhe !== null && (
        <p className="turno-detalhe" aria-hidden="true">
          {detalhe}
        </p>
      )}
    </>
  );
}

function Producao({ operacao }: { operacao: Operacao }) {
  const dias = ultimosDiasProducao(operacao.producao);
  if (dias.length === 0) {
    return <p className="detalhe-aviso">Sem produção.</p>;
  }
  return <GradeProducao dias={dias} />;
}

export function DetalheDaOperacao({ operacao }: { operacao: Operacao }) {
  return (
    <article className="detalhe-operacao" aria-label={`${ROTULO_TIPO[operacao.tipo]}, viagem ${operacao.viagem}`}>
      <h5>
        {ROTULO_TIPO[operacao.tipo]}
        {operacao.produto !== null && ` · ${operacao.produto}`}
        <span className="detalhe-lido"> · {textoDetalheLido(operacao)}</span>
      </h5>
      <h6>Porões</h6>
      <Poroes poroes={operacao.poroes} />
      <h6>Produção nos últimos 3 dias</h6>
      <Producao operacao={operacao} />
    </article>
  );
}
