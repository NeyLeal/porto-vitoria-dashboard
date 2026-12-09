import { anosDoPeriodo, diaInicioDoPeriodo, mesesDoPeriodo, type PeriodoId } from '../dominio/periodo';
import { buscarJson, urlArquivo } from './cliente';
import { ehAborto } from './erros';
import type { DadosAgora, DadosColeta, DiaIndicadores, HoraBercos, Visita } from './tipos';
import {
  validarAgora,
  validarBercosMes,
  validarColeta,
  validarDiario,
  validarIndice,
  validarVisitas,
} from './validar';

export interface CargaAgora {
  agora: DadosAgora;
  coleta: DadosColeta | null;
}

export interface CargaHistorico {
  periodo: PeriodoId;
  diaInicio: string | null;
  visitas: Visita[];
  horas: HoraBercos[];
  dias: DiaIndicadores[];
  possuiArquivos: boolean;
}

export async function carregarAgora(base: string, sinal: AbortSignal): Promise<CargaAgora> {
  const [bruto, coleta] = await Promise.all([
    buscarJson(urlArquivo(base, 'agora.json'), sinal),
    buscarJson(urlArquivo(base, 'coleta.json'), sinal)
      .then(validarColeta)
      .catch((erro: unknown) => {
        if (ehAborto(erro)) {
          throw erro;
        }
        return null;
      }),
  ]);
  return { agora: validarAgora(bruto), coleta };
}

export async function carregarHistorico(
  base: string,
  periodo: PeriodoId,
  agoraMs: number,
  sinal: AbortSignal,
): Promise<CargaHistorico> {
  const indice = validarIndice(await buscarJson(urlArquivo(base, 'indice.json'), sinal));
  const diaInicio = diaInicioDoPeriodo(periodo, agoraMs);
  const mesesVisitas = mesesDoPeriodo(indice.visitas, diaInicio);
  const mesesBercos = mesesDoPeriodo(indice.bercos, diaInicio);
  const anos = anosDoPeriodo(indice.diario, diaInicio);
  const [visitas, horas, dias] = await Promise.all([
    Promise.all(
      mesesVisitas.map(async (mes) =>
        validarVisitas(await buscarJson(urlArquivo(base, `visitas/${mes}.json`), sinal)),
      ),
    ),
    Promise.all(
      mesesBercos.map(async (mes) =>
        validarBercosMes(await buscarJson(urlArquivo(base, `bercos/${mes}.json`), sinal)),
      ),
    ),
    Promise.all(
      anos.map(async (ano) => validarDiario(await buscarJson(urlArquivo(base, `diario/${ano}.json`), sinal))),
    ),
  ]);
  return {
    periodo,
    diaInicio,
    visitas: visitas.flat(),
    horas: horas.flat(),
    dias: dias.flat(),
    possuiArquivos: mesesVisitas.length + mesesBercos.length + anos.length > 0,
  };
}
