import { PERIODOS, type PeriodoId } from '../dominio/periodo';
import type { Filtros as EstadoFiltros, FiltrosCategoria, OpcoesFiltro } from '../dominio/filtros';

export type CampoFiltro = 'periodo' | 'terminal' | 'carga' | 'sentido' | 'empresa';

export const CAMPOS_NAVIOS: readonly CampoFiltro[] = ['terminal', 'carga', 'sentido', 'empresa'];
export const CAMPOS_HISTORICO: readonly CampoFiltro[] = ['periodo', 'terminal', 'carga', 'sentido', 'empresa'];
export const CAMPOS_EMPRESA: readonly CampoFiltro[] = ['empresa'];

interface Props {
  filtros: EstadoFiltros;
  opcoes: OpcoesFiltro;
  campos: readonly CampoFiltro[];
  onMudar: (filtros: EstadoFiltros) => void;
}

interface CampoProps {
  id: string;
  rotulo: string;
  valor: string;
  opcoes: readonly { valor: string; rotulo: string }[];
  onMudar: (valor: string) => void;
}

function Campo({ id, rotulo, valor, opcoes, onMudar }: CampoProps) {
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <select
        id={id}
        value={valor}
        onChange={(evento) => {
          onMudar(evento.target.value);
        }}
      >
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
    </div>
  );
}

function comTodos(rotulo: string, valores: readonly string[], atual: string | null): { valor: string; rotulo: string }[] {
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
        <Campo
          id="filtro-periodo"
          rotulo="Período"
          valor={filtros.periodo}
          opcoes={PERIODOS.map((periodo) => ({ valor: periodo.id, rotulo: periodo.rotulo }))}
          onMudar={(valor) => {
            onMudar({ ...filtros, periodo: valor as PeriodoId });
          }}
        />
      )}
      {campos.includes('terminal') && (
        <Campo
          id="filtro-terminal"
          rotulo="Terminal"
          valor={filtros.terminal ?? ''}
          opcoes={comTodos('Todos os terminais', opcoes.terminais, filtros.terminal)}
          onMudar={(valor) => {
            mudarCategoria('terminal', valor);
          }}
        />
      )}
      {campos.includes('carga') && (
        <Campo
          id="filtro-carga"
          rotulo="Tipo de carga"
          valor={filtros.carga ?? ''}
          opcoes={comTodos('Todas as cargas', opcoes.cargas, filtros.carga)}
          onMudar={(valor) => {
            mudarCategoria('carga', valor);
          }}
        />
      )}
      {campos.includes('sentido') && (
        <Campo
          id="filtro-sentido"
          rotulo="Sentido"
          valor={filtros.sentido ?? ''}
          opcoes={comTodos('Todos os sentidos', opcoes.sentidos, filtros.sentido)}
          onMudar={(valor) => {
            mudarCategoria('sentido', valor);
          }}
        />
      )}
      {campos.includes('empresa') && (
        <div className="campo">
          <label htmlFor="filtro-empresa">Empresa</label>
          <input
            id="filtro-empresa"
            type="text"
            list="lista-empresas"
            autoComplete="off"
            maxLength={100}
            aria-describedby="ajuda-empresa"
            value={filtros.empresa ?? ''}
            onChange={(evento) => {
              mudarCategoria('empresa', evento.target.value);
            }}
          />
          <span id="ajuda-empresa" className="campo-ajuda">
            Busca por agência ou operador
          </span>
          <datalist id="lista-empresas">
            {opcoes.empresas.map((empresa) => (
              <option key={empresa} value={empresa} />
            ))}
          </datalist>
        </div>
      )}
    </form>
  );
}
