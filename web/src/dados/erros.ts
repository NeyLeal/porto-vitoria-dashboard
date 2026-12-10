export type TipoErro = 'rede' | 'http' | 'json' | 'versao' | 'esquema' | 'limite' | 'tamanho';

interface DetalhesErro {
  status?: number;
  mensagemApi?: string | null;
  codigo?: string | null;
}

export class ErroDados extends Error {
  readonly tipo: TipoErro;
  readonly status: number | null;
  readonly mensagemApi: string | null;
  readonly codigo: string | null;

  constructor(tipo: TipoErro, mensagem: string, detalhes: DetalhesErro = {}) {
    super(mensagem);
    this.name = 'ErroDados';
    this.tipo = tipo;
    this.status = detalhes.status ?? null;
    this.mensagemApi = detalhes.mensagemApi ?? null;
    this.codigo = detalhes.codigo ?? null;
  }
}

export function ehAborto(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === 'AbortError';
}
