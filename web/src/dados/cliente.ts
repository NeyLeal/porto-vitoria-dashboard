import { diasAcessosValido } from '../dominio/acessos';
import { ehAborto, ErroDados } from './erros';
import { LIMITE_BYTES_AGORA, LIMITE_BYTES_FILA, LIMITE_BYTES_PADRAO, LIMITE_BYTES_SAUDE } from './limites';
import type { Acesso, DadosAgora, DadosFila, MotivoColeta, Saude, Sessao } from './tipos';
import { dataHora, falhasDaApi, motivoDaApi, validarAcessos, validarAgora, validarFila, validarSaude, validarSessao } from './validar';

export const CAMINHO_LOGIN = '/api/login';
export const CAMINHO_LOGOUT = '/api/logout';
export const CAMINHO_SESSAO = '/api/sessao';
export const CAMINHO_AGORA = '/api/agora';
export const CAMINHO_ACESSOS = '/api/acessos';
export const CAMINHO_SAUDE = '/api/saude';
export const CAMINHO_FILA = '/api/fila';

const MAX_MENSAGEM = 200;
const MAX_CODIGO = 40;

export interface ClienteApi {
  sessao: () => Promise<Sessao>;
  login: (usuario: string, senha: string) => Promise<void>;
  sair: () => void;
  agora: (sinal: AbortSignal) => Promise<DadosAgora>;
  acessos: (dias: number, sinal: AbortSignal) => Promise<Acesso[]>;
  saude: (sinal: AbortSignal) => Promise<Saude>;
  fila: (sinal: AbortSignal) => Promise<DadosFila>;
  encerrar: () => void;
  retomar: () => void;
}

interface Pedido {
  caminho: string;
  metodo: 'GET' | 'POST';
  corpo?: unknown;
  limite: number;
  livre: boolean;
  sinal?: AbortSignal;
}

function abortar(): DOMException {
  return new DOMException('Requisição cancelada.', 'AbortError');
}

function textoCurto(valor: unknown, maximo: number): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const aparado = valor.trim();
  return aparado === '' || aparado.length > maximo ? null : aparado;
}

async function lerTexto(resposta: Response, limite: number): Promise<string> {
  const declarado = Number(resposta.headers.get('content-length'));
  if (Number.isFinite(declarado) && declarado > limite) {
    throw new ErroDados('tamanho', 'A resposta da API é grande demais.');
  }
  if (resposta.body === null) {
    return '';
  }
  const leitor = resposta.body.getReader();
  const decodificador = new TextDecoder();
  let total = 0;
  let conteudo = '';
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel();
      throw new ErroDados('tamanho', 'A resposta da API é grande demais.');
    }
    conteudo += decodificador.decode(value, { stream: true });
  }
  return conteudo + decodificador.decode();
}

function interpretarJson(conteudo: string): unknown {
  try {
    return JSON.parse(conteudo) as unknown;
  } catch {
    throw new ErroDados('json', 'A API devolveu um JSON inválido.');
  }
}

function erroHttp(status: number, conteudo: string, tipoJson: boolean): ErroDados {
  let mensagemApi: string | null = null;
  let codigo: string | null = null;
  let motivo: MotivoColeta | null = null;
  let falhasSeguidas: number | null = null;
  let ultimaExecucao: string | null = null;
  if (tipoJson) {
    try {
      const corpo = JSON.parse(conteudo) as unknown;
      if (typeof corpo === 'object' && corpo !== null) {
        const campos = corpo as Record<string, unknown>;
        mensagemApi = textoCurto(campos['mensagem'], MAX_MENSAGEM);
        codigo = textoCurto(campos['erro'], MAX_CODIGO);
        motivo = motivoDaApi(campos['motivo']);
        falhasSeguidas = falhasDaApi(campos['falhas_seguidas']);
        ultimaExecucao = dataHora(campos['ultima_execucao']);
      }
    } catch {
      mensagemApi = null;
    }
  }
  return new ErroDados('http', `A API respondeu com erro HTTP ${String(status)}.`, {
    status,
    mensagemApi,
    codigo,
    motivo,
    falhas_seguidas: falhasSeguidas,
    ultima_execucao: ultimaExecucao,
  });
}

export function criarClienteApi(aoSemSessao: () => void): ClienteApi {
  const pendentes = new Set<AbortController>();
  let bloqueado = false;
  let saida: Promise<unknown> = Promise.resolve();

  const encerrar = (): void => {
    bloqueado = true;
    for (const controlador of pendentes) {
      controlador.abort();
    }
    pendentes.clear();
  };

  const requisitar = async (pedido: Pedido): Promise<unknown> => {
    if (bloqueado && !pedido.livre) {
      throw abortar();
    }
    const controlador = new AbortController();
    pendentes.add(controlador);
    const aoCancelarFora = (): void => {
      controlador.abort();
    };
    pedido.sinal?.addEventListener('abort', aoCancelarFora, { once: true });
    try {
      if (pedido.sinal?.aborted === true) {
        throw abortar();
      }
      const cabecalhos: Record<string, string> = { Accept: 'application/json' };
      if (pedido.corpo !== undefined) {
        cabecalhos['Content-Type'] = 'application/json';
      }
      let resposta: Response;
      try {
        resposta = await fetch(pedido.caminho, {
          method: pedido.metodo,
          headers: cabecalhos,
          body: pedido.corpo === undefined ? undefined : JSON.stringify(pedido.corpo),
          credentials: 'same-origin',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          signal: controlador.signal,
        });
      } catch (erro) {
        if (ehAborto(erro) || controlador.signal.aborted) {
          throw abortar();
        }
        throw new ErroDados('rede', 'Não foi possível conectar à API.');
      }
      if (controlador.signal.aborted) {
        throw abortar();
      }
      if (resposta.status === 401 && !pedido.livre) {
        if (!bloqueado) {
          encerrar();
          aoSemSessao();
        }
        throw abortar();
      }
      const tipoJson = (resposta.headers.get('content-type') ?? '').toLowerCase().includes('application/json');
      const conteudo = resposta.status === 204 ? '' : await lerTexto(resposta, pedido.limite);
      if (controlador.signal.aborted as boolean) {
        throw abortar();
      }
      if (!resposta.ok) {
        throw erroHttp(resposta.status, conteudo, tipoJson);
      }
      if (resposta.status === 204) {
        return undefined;
      }
      if (!tipoJson) {
        throw new ErroDados('json', 'A API não devolveu JSON.');
      }
      return interpretarJson(conteudo);
    } catch (erro) {
      if (controlador.signal.aborted && !(erro instanceof ErroDados && erro.tipo === 'http')) {
        throw abortar();
      }
      throw erro;
    } finally {
      pedido.sinal?.removeEventListener('abort', aoCancelarFora);
      pendentes.delete(controlador);
    }
  };

  return {
    sessao: async () =>
      validarSessao(
        await requisitar({ caminho: CAMINHO_SESSAO, metodo: 'GET', limite: LIMITE_BYTES_PADRAO, livre: true }),
      ),
    login: async (usuario, senha) => {
      await saida;
      await requisitar({
        caminho: CAMINHO_LOGIN,
        metodo: 'POST',
        corpo: { usuario, senha },
        limite: LIMITE_BYTES_PADRAO,
        livre: true,
      });
    },
    sair: () => {
      encerrar();
      saida = requisitar({
        caminho: CAMINHO_LOGOUT,
        metodo: 'POST',
        limite: LIMITE_BYTES_PADRAO,
        livre: true,
      }).catch(() => undefined);
    },
    agora: async (sinal) =>
      validarAgora(
        await requisitar({ caminho: CAMINHO_AGORA, metodo: 'GET', limite: LIMITE_BYTES_AGORA, livre: false, sinal }),
      ),
    acessos: async (dias, sinal) => {
      const parametros = new URLSearchParams({ dias: String(diasAcessosValido(dias)) });
      return validarAcessos(
        await requisitar({
          caminho: `${CAMINHO_ACESSOS}?${parametros.toString()}`,
          metodo: 'GET',
          limite: LIMITE_BYTES_PADRAO,
          livre: false,
          sinal,
        }),
      );
    },
    saude: async (sinal) =>
      validarSaude(
        await requisitar({ caminho: CAMINHO_SAUDE, metodo: 'GET', limite: LIMITE_BYTES_SAUDE, livre: false, sinal }),
      ),
    fila: async (sinal) =>
      validarFila(
        await requisitar({ caminho: CAMINHO_FILA, metodo: 'GET', limite: LIMITE_BYTES_FILA, livre: false, sinal }),
      ),
    encerrar,
    retomar: () => {
      bloqueado = false;
    },
  };
}
