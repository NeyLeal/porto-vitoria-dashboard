import { ListaSuspensa, type OpcaoLista } from './ListaSuspensa';
import { ROTULO_SITUACAO, ROTULO_TIPO } from './rotulos';
import type { SituacaoOperacao, TipoOperacao } from '../dados/tipos';
import type { Filtros as EstadoFiltros } from '../dominio/operacoes';

interface Props {
  filtros: EstadoFiltros;
  terminais: readonly string[];
  onMudar: (filtros: EstadoFiltros) => void;
}

const TIPOS: readonly TipoOperacao[] = ['volume', 'conteiner', 'veiculo'];
const SITUACOES: readonly SituacaoOperacao[] = ['em_operacao', 'aguardando', 'encerrada'];

function opcoesTerminal(terminais: readonly string[], atual: string | null): OpcaoLista[] {
  const lista = atual !== null && !terminais.includes(atual) ? [...terminais, atual] : terminais;
  return [{ valor: '', rotulo: 'Todos os terminais' }, ...lista.map((valor) => ({ valor, rotulo: valor }))];
}

function ehTipo(valor: string): valor is TipoOperacao {
  return (TIPOS as readonly string[]).includes(valor);
}

function ehSituacao(valor: string): valor is SituacaoOperacao {
  return (SITUACOES as readonly string[]).includes(valor);
}

export function Filtros({ filtros, terminais, onMudar }: Props) {
  return (
    <form
      className="filtros"
      aria-label="Filtros"
      onSubmit={(evento) => {
        evento.preventDefault();
      }}
    >
      <ListaSuspensa
        rotulo="Terminal"
        valor={filtros.terminal ?? ''}
        opcoes={opcoesTerminal(terminais, filtros.terminal)}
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
