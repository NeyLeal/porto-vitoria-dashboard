import { ListaSuspensa, type OpcaoLista } from './ListaSuspensa';
import { ROTULO_SITUACAO, ROTULO_TIPO } from './rotulos';
import type { SituacaoOperacao, TipoOperacao } from '../dados/tipos';
import type { Filtros as EstadoFiltros } from '../dominio/operacoes';

interface Props {
  filtros: EstadoFiltros;
  operadores: readonly string[];
  terminais: readonly string[];
  onMudar: (filtros: EstadoFiltros) => void;
}

const TIPOS: readonly TipoOperacao[] = ['volume', 'conteiner', 'veiculo'];
const SITUACOES: readonly SituacaoOperacao[] = ['em_operacao', 'aguardando', 'encerrada'];

export function opcoesPersistentes(valores: readonly string[], atual: string | null, rotuloTodos: string): OpcaoLista[] {
  const lista = atual !== null && !valores.includes(atual) ? [...valores, atual] : valores;
  return [{ valor: '', rotulo: rotuloTodos }, ...lista.map((valor) => ({ valor, rotulo: valor }))];
}

function ehTipo(valor: string): valor is TipoOperacao {
  return (TIPOS as readonly string[]).includes(valor);
}

function ehSituacao(valor: string): valor is SituacaoOperacao {
  return (SITUACOES as readonly string[]).includes(valor);
}

export function Filtros({ filtros, operadores, terminais, onMudar }: Props) {
  return (
    <form
      className="filtros"
      aria-label="Filtros"
      onSubmit={(evento) => {
        evento.preventDefault();
      }}
    >
      <ListaSuspensa
        rotulo="Operador"
        valor={filtros.operador ?? ''}
        opcoes={opcoesPersistentes(operadores, filtros.operador, 'Todos os operadores')}
        onMudar={(valor) => {
          onMudar({ ...filtros, operador: valor === '' ? null : valor });
        }}
      />
      <ListaSuspensa
        rotulo="Terminal"
        valor={filtros.terminal ?? ''}
        opcoes={opcoesPersistentes(terminais, filtros.terminal, 'Todos os terminais')}
        onMudar={(valor) => {
          onMudar({ ...filtros, terminal: valor === '' ? null : valor });
        }}
      />
      <ListaSuspensa
        rotulo="Tipo"
        valor={filtros.tipo ?? ''}
        opcoes={[{ valor: '', rotulo: 'Todos os tipos' }, ...TIPOS.map((valor) => ({ valor, rotulo: ROTULO_TIPO[valor] }))]}
        onMudar={(valor) => {
          onMudar({ ...filtros, tipo: ehTipo(valor) ? valor : null });
        }}
      />
      <ListaSuspensa
        rotulo="Situação"
        valor={filtros.situacao ?? ''}
        opcoes={[
          { valor: '', rotulo: 'Todas as situações' },
          ...SITUACOES.map((valor) => ({ valor, rotulo: ROTULO_SITUACAO[valor] })),
        ]}
        onMudar={(valor) => {
          onMudar({ ...filtros, situacao: ehSituacao(valor) ? valor : null });
        }}
      />
    </form>
  );
}
