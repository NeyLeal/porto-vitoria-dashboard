import type { ReactNode } from 'react';
import { Dica } from './Dica';

export interface LinhaTabela {
  chave: string;
  celulas: ReactNode[];
}

export interface ColunaComDica {
  rotulo: string;
  dica: string;
}

export type Coluna = string | ColunaComDica;

export const COLUNA_AGENCIA: ColunaComDica = {
  rotulo: 'Agência',
  dica: 'Empresa que representa o navio no porto.',
};

export const COLUNA_OPERADOR: ColunaComDica = {
  rotulo: 'Operador portuário',
  dica: 'Empresa que faz a carga e a descarga do navio, por exemplo MULTILIFT.',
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

export function Tabela({ legenda, colunas, linhas, mensagemVazia = 'Nenhum item para mostrar.' }: Props) {
  return (
    <div className="tabela-rolagem" role="region" aria-label={legenda} tabIndex={0}>
      <table>
        <caption>{legenda}</caption>
        <thead>
          <tr>
            {colunas.map((coluna) => (
              <th key={rotuloDa(coluna)} scope="col" aria-label={rotuloDa(coluna)}>
                {rotuloDa(coluna)}
                {typeof coluna !== 'string' && <Dica rotulo={coluna.rotulo} texto={coluna.dica} />}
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
                  <td key={`${linha.chave}-${String(indice)}`}>{celula}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
