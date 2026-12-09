import type { ReactNode } from 'react';

export interface LinhaTabela {
  chave: string;
  celulas: ReactNode[];
}

interface Props {
  legenda: string;
  colunas: readonly string[];
  linhas: readonly LinhaTabela[];
  mensagemVazia?: string;
}

export function Tabela({ legenda, colunas, linhas, mensagemVazia = 'Nenhum item para mostrar.' }: Props) {
  return (
    <div className="tabela-rolagem" role="region" aria-label={legenda} tabIndex={0}>
      <table>
        <caption>{legenda}</caption>
        <thead>
          <tr>
            {colunas.map((coluna) => (
              <th key={coluna} scope="col">
                {coluna}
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
