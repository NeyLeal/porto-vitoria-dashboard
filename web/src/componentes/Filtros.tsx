import { ListaSuspensa, type OpcaoLista } from './ListaSuspensa';
import { PERIODOS, type PeriodoId } from '../dominio/periodo';
import type { Filtros as EstadoFiltros, FiltrosCategoria, OpcoesFiltro } from '../dominio/filtros';

export type CampoFiltro = 'periodo' | 'terminal' | 'carga' | 'sentido' | 'empresa';

export const CAMPOS_NAVIOS: readonly CampoFiltro[] = ['terminal', 'carga', 'sentido', 'empresa'];
export const CAMPOS_HISTORICO: readonly CampoFiltro[] = ['periodo', 'terminal', 'carga', 'sentido', 'empresa'];
export const CAMPOS_FILA: readonly CampoFiltro[] = ['terminal', 'empresa'];
export const CAMPOS_EMPRESA: readonly CampoFiltro[] = ['empresa'];

interface Props {
  filtros: EstadoFiltros;
  opcoes: OpcoesFiltro;
  campos: readonly CampoFiltro[];
  onMudar: (filtros: EstadoFiltros) => void;
}

function comTodos(rotulo: string, valores: readonly string[], atual: string | null): OpcaoLista[] {
  const lista = atual !== null && !valores.includes(atual) ? [...valores, atual] : valores;
  return [{ valor: '', rotulo }, ...lista.map((valor) => ({ valor, rotulo: valor }))];
}

export function Filtros({ filtros, opcoes, campos, onMudar }: Props) {
  const mudarCategoria = (chave: keyof FiltrosCategoria, valor: string): void => {
    onMudar({ ...filtros, [chave]: valor === '' ? null : valor });
  };
  return (
    <form className="filtros" aria-label="Filtros" onSubmit={(evento) => { evento.preventDefault(); }}>
      {campos.includes('periodo') && (
        <ListaSuspensa
          rotulo="Período"
          valor={filtros.periodo}
          opcoes={PERIODOS.map((periodo) => ({ valor: periodo.id, rotulo: periodo.rotulo }))}
          onMudar={(valor) => {
            onMudar({ ...filtros, periodo: valor as PeriodoId });
          }}
        />
      )}
      {campos.includes('terminal') && (
        <ListaSuspensa
          rotulo="Terminal"
          valor={filtros.terminal ?? ''}
          opcoes={comTodos('Todos os terminais', opcoes.terminais, filtros.terminal)}
          onMudar={(valor) => {
            mudarCategoria('terminal', valor);
          }}
        />
      )}
      {campos.includes('carga') && (
        <ListaSuspensa
          rotulo="Tipo de carga"
          valor={filtros.carga ?? ''}
          opcoes={comTodos('Todas as cargas', opcoes.cargas, filtros.carga)}
          onMudar={(valor) => {
            mudarCategoria('carga', valor);
          }}
        />
      )}
      {campos.includes('sentido') && (
        <ListaSuspensa
          rotulo="Sentido"
          valor={filtros.sentido ?? ''}
          opcoes={comTodos('Todos os sentidos', opcoes.sentidos, filtros.sentido)}
          onMudar={(valor) => {
            mudarCategoria('sentido', valor);
          }}
        />
      )}
      {campos.includes('empresa') && (
        <ListaSuspensa
          rotulo="Empresa"
          valor={filtros.empresa ?? ''}
          opcoes={comTodos('Todas as empresas', opcoes.empresas, filtros.empresa)}
          onMudar={(valor) => {
            mudarCategoria('empresa', valor);
          }}
        />
      )}
    </form>
  );
}
