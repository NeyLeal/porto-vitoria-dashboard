export const QUANTIDADE_FONTES = 6;

export type LinhaFonte = {
  id: string;
  hash: string | null;
  resultado: string | null;
  status: string;
  dados: string | null;
};

export type EstadoColeta = {
  ponteiro: number;
  fontes: LinhaFonte[];
};

export type EntradaColeta = {
  fonteId: string;
  status: string;
  hash: string | null;
  resultado: string | null;
  dados: string | null;
  corpo: string | null;
  agoraIso: string;
  leuFonte: boolean;
};

export interface DestinoDaColeta {
  estadoColeta(): Promise<EstadoColeta>;
  gravarColeta(entrada: EntradaColeta): Promise<void>;
}
