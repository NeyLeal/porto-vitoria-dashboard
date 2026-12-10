import { useEffect, useState } from 'react';
import type { ClienteApi } from '../dados/cliente';
import { ehAborto, ErroDados } from '../dados/erros';
import type { Acesso } from '../dados/tipos';
import { TextoLongo } from '../componentes/Celulas';
import { Carregando, ErroComRepeticao } from '../componentes/Estados';
import { ListaSuspensa } from '../componentes/ListaSuspensa';
import { Tabela } from '../componentes/Tabela';
import {
  DIAS_ACESSOS,
  DIAS_ACESSOS_PADRAO,
  diasAcessosValido,
  ROTULO_RESULTADO_ACESSO,
  type DiasAcessos,
} from '../dominio/acessos';
import { formatarDataHora, SEM_VALOR } from '../dominio/formato';

interface Props {
  cliente: ClienteApi;
}

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'ok'; acessos: Acesso[] }
  | { tipo: 'restrito' }
  | { tipo: 'erro' };

export const MENSAGEM_ACESSO_RESTRITO = 'Acesso restrito.';

export function Acessos({ cliente }: Props) {
  const [dias, definirDias] = useState<DiasAcessos>(DIAS_ACESSOS_PADRAO);
  const [estado, definirEstado] = useState<Estado>({ tipo: 'carregando' });
  const [tentativa, definirTentativa] = useState(0);

  useEffect(() => {
    const controlador = new AbortController();
    cliente
      .acessos(dias, controlador.signal)
      .then((acessos) => {
        definirEstado({ tipo: 'ok', acessos });
      })
      .catch((falha: unknown) => {
        if (ehAborto(falha)) {
          return;
        }
        if (falha instanceof ErroDados && falha.status === 403) {
          definirEstado({ tipo: 'restrito' });
          return;
        }
        definirEstado({ tipo: 'erro' });
      });
    return () => {
      controlador.abort();
    };
  }, [cliente, dias, tentativa]);

  return (
    <section aria-labelledby="titulo-acessos">
      <h2 id="titulo-acessos">Acessos</h2>
      {estado.tipo !== 'restrito' && (
        <form className="filtros" aria-label="Período dos acessos" onSubmit={(evento) => { evento.preventDefault(); }}>
          <ListaSuspensa
            rotulo="Período"
            valor={String(dias)}
            opcoes={DIAS_ACESSOS.map((opcao) => ({ valor: String(opcao), rotulo: `Últimos ${String(opcao)} dias` }))}
            onMudar={(valor) => {
              definirEstado({ tipo: 'carregando' });
              definirDias(diasAcessosValido(Number(valor)));
            }}
          />
        </form>
      )}
      {estado.tipo === 'carregando' && <Carregando mensagem="Carregando acessos…" />}
      {estado.tipo === 'restrito' && (
        <p role="alert" className="estado estado-erro">
          {MENSAGEM_ACESSO_RESTRITO}
        </p>
      )}
      {estado.tipo === 'erro' && (
        <ErroComRepeticao
          mensagem="Não foi possível carregar os acessos."
          onRepetir={() => {
            definirEstado({ tipo: 'carregando' });
            definirTentativa((anterior) => anterior + 1);
          }}
        />
      )}
      {estado.tipo === 'ok' && (
        <>
          <p role="status" className="contagem">
            {estado.acessos.length} {estado.acessos.length === 1 ? 'registro' : 'registros'}
          </p>
          <Tabela
            legenda="Acessos ao painel"
            colunas={['Data e hora', 'Usuário', 'Resultado', 'IP', 'Navegador']}
            mensagemVazia="Nenhum acesso no período."
            linhas={estado.acessos.map((acesso, indice) => ({
              chave: `${acesso.em ?? 'sem-data'}-${String(indice)}`,
              celulas: [
                formatarDataHora(acesso.em),
                <TextoLongo texto={acesso.usuario} />,
                acesso.resultado === null ? SEM_VALOR : ROTULO_RESULTADO_ACESSO[acesso.resultado],
                acesso.ip ?? SEM_VALOR,
                <TextoLongo texto={acesso.navegador} />,
              ],
            }))}
          />
        </>
      )}
    </section>
  );
}
