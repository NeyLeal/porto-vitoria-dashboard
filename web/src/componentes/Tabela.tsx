import type { ReactNode } from 'react';
import { Dica } from './Dica';

export interface LinhaTabela {
  chave: string;
  celulas: ReactNode[];
}

export interface ColunaDetalhada {
  rotulo: string;
  nomeCompleto?: string;
  dica?: string;
  numerica?: boolean;
}

export type Coluna = string | ColunaDetalhada;

export function numerica(rotulo: string): ColunaDetalhada {
  return { rotulo, numerica: true };
}

export const COLUNA_AGENCIA: ColunaDetalhada = {
  rotulo: 'Agência',
  dica: 'Empresa que representa o navio no porto.',
};

export const COLUNA_OPERADOR: ColunaDetalhada = {
  rotulo: 'Operador',
  nomeCompleto: 'Operador portuário',
  dica: 'Empresa que faz a carga e a descarga do navio, por exemplo MULTILIFT.',
};

export const COLUNA_PROGRESSO: ColunaDetalhada = {
  rotulo: 'Progresso',
  dica: 'Quanto da carga já foi movimentado e quanto falta, calculado a partir do total e do % informados pela Vports',
  numerica: true,
};

interface Props {
  legenda: string;
  colunas: readonly Coluna[];
  linhas: readonly LinhaTabela[];
  mensagemVazia?: string;
}

function rotuloDa(coluna: Coluna): string {
  return typeof coluna === 'string' ? coluna : coluna.rotulo;
}

function ehNumerica(coluna: Coluna | undefined): boolean {
  return coluna !== undefined && typeof coluna !== 'string' && coluna.numerica === true;
}

export function Tabela({ legenda, colunas, linhas, mensagemVazia = 'Nenhum item para mostrar.' }: Props) {
  return (
    <div className="tabela-rolagem" role="region" aria-label={legenda} tabIndex={0}>
      <table>
        <caption>{legenda}</caption>
        <thead>
          <tr>
            {colunas.map((coluna) => (
              <th key={rotuloDa(coluna)} scope="col" aria-label={rotuloDa(coluna)} className={ehNumerica(coluna) ? 'num' : undefined}>
                {rotuloDa(coluna)}
                {typeof coluna !== 'string' && coluna.dica !== undefined && (
                  <Dica rotulo={coluna.nomeCompleto ?? coluna.rotulo} texto={coluna.dica} />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 ? (
            <tr>
              <td colSpan={colunas.length}>{mensagemVazia}</td>
            </tr>
          ) : (
            linhas.map((linha) => (
              <tr key={linha.chave}>
                {linha.celulas.map((celula, indice) => (
                  <td key={`${linha.chave}-${String(indice)}`} className={ehNumerica(colunas[indice]) ? 'num' : undefined}>
                    {celula}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
