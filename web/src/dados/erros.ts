import type { MotivoColeta } from './tipos';

export type TipoErro = 'rede' | 'http' | 'json' | 'versao' | 'esquema' | 'limite' | 'tamanho';

interface DetalhesErro {
  status?: number;
  mensagemApi?: string | null;
  codigo?: string | null;
  motivo?: MotivoColeta | null;
  falhas_seguidas?: number | null;
  ultima_execucao?: string | null;
}

export class ErroDados extends Error {
  readonly tipo: TipoErro;
  readonly status: number | null;
  readonly mensagemApi: string | null;
  readonly codigo: string | null;
  readonly motivo: MotivoColeta | null;
  readonly falhas_seguidas: number | null;
  readonly ultima_execucao: string | null;

  constructor(tipo: TipoErro, mensagem: string, detalhes: DetalhesErro = {}) {
    super(mensagem);
    this.name = 'ErroDados';
    this.tipo = tipo;
    this.status = detalhes.status ?? null;
    this.mensagemApi = detalhes.mensagemApi ?? null;
    this.codigo = detalhes.codigo ?? null;
    this.motivo = detalhes.motivo ?? null;
    this.falhas_seguidas = detalhes.falhas_seguidas ?? null;
    this.ultima_execucao = detalhes.ultima_execucao ?? null;
  }
}

export function ehAborto(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === 'AbortError';
}
