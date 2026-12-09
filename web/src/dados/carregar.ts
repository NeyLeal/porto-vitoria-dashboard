import { anosDoPeriodo, diaInicioDoPeriodo, mesesDoPeriodo, type PeriodoId } from '../dominio/periodo';
import { buscarJson, urlArquivo } from './cliente';
import { ehAborto } from './erros';
import {
  baseDoCommit,
  buscarShaPrincipal,
  INTERVALO_MINIMO_API_MS,
  repositorioDaBase,
} from './shaPrincipal';
import type { DadosAgora, DadosColeta, DiaIndicadores, Visita } from './tipos';
import { validarAgora, validarColeta, validarDiario, validarIndice, validarVisitas } from './validar';

export interface CargaAgora {
  agora: DadosAgora;
  coleta: DadosColeta | null;
}

export interface CargaHistorico {
  periodo: PeriodoId;
  diaInicio: string | null;
  visitas: Visita[];
  dias: DiaIndicadores[];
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

export function criarCarregadorDoClique(base: string): (sinal: AbortSignal) => Promise<CargaAgora> {
  let ultimoUsoDaApi: number | null = null;
  return async (sinal) => {
    const repositorio = repositorioDaBase(base);
    const agoraMs = Date.now();
    const liberado = ultimoUsoDaApi === null || agoraMs - ultimoUsoDaApi >= INTERVALO_MINIMO_API_MS;
    if (repositorio !== null && liberado) {
      ultimoUsoDaApi = agoraMs;
      const sha = await buscarShaPrincipal(repositorio, sinal);
      if (sha !== null) {
        try {
          return await carregarAgora(baseDoCommit(repositorio, sha), sinal);
        } catch (erro) {
          if (ehAborto(erro)) {
            throw erro;
          }
        }
      }
    }
    return carregarAgora(base, sinal);
  };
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
  const anos = anosDoPeriodo(indice.diario, diaInicio);
  const [visitas, dias] = await Promise.all([
    Promise.all(
      mesesVisitas.map(async (mes) =>
        validarVisitas(await buscarJson(urlArquivo(base, `visitas/${mes}.json`), sinal)),
      ),
    ),
    Promise.all(
      anos.map(async (ano) => validarDiario(await buscarJson(urlArquivo(base, `diario/${ano}.json`), sinal))),
    ),
  ]);
  return { periodo, diaInicio, visitas: visitas.flat(), dias: dias.flat() };
}
