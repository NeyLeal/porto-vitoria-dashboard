import type { DadosAgora } from '../dados/tipos';
import { formatarDataHora } from '../dominio/formato';

const URL_VPORTS = 'https://vports.com.br';
const URL_REPOSITORIO = 'https://github.com/NeyLeal/porto-vitoria-dashboard';

interface Props {
  agora: DadosAgora | null;
}

export function fontesComProblema(agora: DadosAgora | null): string[] {
  if (agora === null) {
    return [];
  }
  return [...agora.fontes.entries()].filter(([, status]) => status !== 'ok' && status !== 'sem_credencial').map(([nome]) => nome);
}

export function Rodape({ agora }: Props) {
  const problemas = fontesComProblema(agora);
  return (
    <footer className="rodape">
      {problemas.length > 0 && (
        <p role="status" className="aviso-fontes">
          Atenção: {problemas.length === 1 ? 'a fonte' : 'as fontes'} {problemas.join(', ')} não{' '}
          {problemas.length === 1 ? 'foi atualizada' : 'foram atualizadas'} na última coleta; esses dados podem estar
          defasados.
        </p>
      )}
      <p>
        Última coleta: <time dateTime={agora?.coletado_em ?? undefined}>{formatarDataHora(agora?.coletado_em ?? null)}</time>{' '}
        (horário de Brasília)
      </p>
      <p>
        Fonte dos dados:{' '}
        <a href={URL_VPORTS} target="_blank" rel="noopener noreferrer">
          Vports
        </a>
        . Código do painel:{' '}
        <a href={URL_REPOSITORIO} target="_blank" rel="noopener noreferrer">
          repositório no GitHub
        </a>
        .
      </p>
    </footer>
  );
}
