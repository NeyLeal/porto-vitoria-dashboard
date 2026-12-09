export type TipoErro = 'rede' | 'http' | 'json' | 'versao' | 'esquema' | 'limite' | 'tamanho';

export class ErroDados extends Error {
  readonly tipo: TipoErro;

  constructor(tipo: TipoErro, mensagem: string) {
    super(mensagem);
    this.name = 'ErroDados';
    this.tipo = tipo;
  }
}

export function ehAborto(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === 'AbortError';
}
