import { PERIODOS, type PeriodoId } from '../dominio/periodo';
import type { Filtros as EstadoFiltros, FiltrosCategoria, OpcoesFiltro } from '../dominio/filtros';

interface Props {
  filtros: EstadoFiltros;
  opcoes: OpcoesFiltro;
  mostrarPeriodo: boolean;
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

export function Filtros({ filtros, opcoes, mostrarPeriodo, onMudar }: Props) {
  const mudarCategoria = (chave: keyof FiltrosCategoria, valor: string): void => {
    onMudar({ ...filtros, [chave]: valor === '' ? null : valor });
  };
  return (
    <form className="filtros" aria-label="Filtros" onSubmit={(evento) => { evento.preventDefault(); }}>
      {mostrarPeriodo && (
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
      <Campo
        id="filtro-terminal"
        rotulo="Terminal"
        valor={filtros.terminal ?? ''}
        opcoes={comTodos('Todos os terminais', opcoes.terminais, filtros.terminal)}
        onMudar={(valor) => {
          mudarCategoria('terminal', valor);
        }}
      />
      <Campo
        id="filtro-carga"
        rotulo="Tipo de carga"
        valor={filtros.carga ?? ''}
        opcoes={comTodos('Todas as cargas', opcoes.cargas, filtros.carga)}
        onMudar={(valor) => {
          mudarCategoria('carga', valor);
        }}
      />
      <Campo
        id="filtro-sentido"
        rotulo="Sentido"
        valor={filtros.sentido ?? ''}
        opcoes={comTodos('Todos os sentidos', opcoes.sentidos, filtros.sentido)}
        onMudar={(valor) => {
          mudarCategoria('sentido', valor);
        }}
      />
    </form>
  );
}
