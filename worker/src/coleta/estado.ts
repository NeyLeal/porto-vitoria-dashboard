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

export type AnteriorDaFonte = {
  hash: string | null;
  resultado: string | null;
  status: string;
};

export type InicioDaColeta = {
  fonteId: string;
  anterior: AnteriorDaFonte | null;
};

export type FonteGuardada = {
  id: string;
  status: string;
  dados: string | null;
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
  avancar?: boolean;
};

export interface DestinoDaColeta {
  iniciarColeta(ids: string[]): Promise<InicioDaColeta>;
  fontesGuardadas(): Promise<FonteGuardada[]>;
  gravarColeta(entrada: EntradaColeta): Promise<void>;
}
