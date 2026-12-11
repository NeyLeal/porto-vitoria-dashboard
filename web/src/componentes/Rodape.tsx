import type { DadosAgora } from '../dados/tipos';
import { formatarDataHora } from '../dominio/formato';

const URL_REPOSITORIO = 'https://github.com/NeyLeal/porto-vitoria-dashboard';

interface Props {
  dados: DadosAgora | null;
}

export function Rodape({ dados }: Props) {
  return (
    <footer className="rodape">
      <p>
        Última leitura do SCE: <time dateTime={dados?.lido_em}>{formatarDataHora(dados?.lido_em ?? null)}</time> (horário
        de Brasília)
      </p>
      <p>
        Fonte dos dados: SCE do sindicato dos conferentes. Código do painel:{' '}
        <a href={URL_REPOSITORIO} target="_blank" rel="noopener noreferrer">
          repositório no GitHub
        </a>
        .
      </p>
    </footer>
  );
}
