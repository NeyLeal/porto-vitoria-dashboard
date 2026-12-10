import { useCallback, useEffect, useRef, useState } from 'react';
import { criarClienteApi } from './dados/cliente';
import type { Sessao } from './dados/tipos';
import { Carregando } from './componentes/Estados';
import {
  MENSAGEM_SESSAO_EXPIRADA,
  MENSAGEM_SESSAO_NAO_MANTIDA,
  mensagemDeLogin,
  mensagemDeVerificacao,
} from './dominio/sessao';
import { Login } from './telas/Login';
import { Painel } from './telas/Painel';

type Fase =
  | { tipo: 'verificando' }
  | { tipo: 'login'; aviso: string | null }
  | { tipo: 'painel'; sessao: Sessao; chave: number; vindoDoLogin: boolean };

export function App() {
  const [fase, definirFase] = useState<Fase>({ tipo: 'verificando' });
  const [cliente] = useState(() =>
    criarClienteApi(() => {
      definirFase({ tipo: 'login', aviso: MENSAGEM_SESSAO_EXPIRADA });
    }),
  );
  const proximaChave = useRef(0);

  useEffect(() => {
    let ativo = true;
    cliente
      .sessao()
      .then((sessao) => {
        if (ativo) {
          proximaChave.current += 1;
          definirFase({ tipo: 'painel', sessao, chave: proximaChave.current, vindoDoLogin: false });
        }
      })
      .catch((erro: unknown) => {
        if (ativo) {
          definirFase({ tipo: 'login', aviso: mensagemDeVerificacao(erro) });
        }
      });
    return () => {
      ativo = false;
    };
  }, [cliente]);

  const entrar = useCallback(
    async (usuario: string, senha: string): Promise<string | null> => {
      cliente.retomar();
      try {
        await cliente.login(usuario, senha);
      } catch (erro) {
        return mensagemDeLogin(erro);
      }
      try {
        const sessao = await cliente.sessao();
        proximaChave.current += 1;
        definirFase({ tipo: 'painel', sessao, chave: proximaChave.current, vindoDoLogin: true });
        return null;
      } catch {
        cliente.encerrar();
        return MENSAGEM_SESSAO_NAO_MANTIDA;
      }
    },
    [cliente],
  );

  const sair = useCallback(() => {
    cliente.sair();
    definirFase({ tipo: 'login', aviso: null });
  }, [cliente]);

  if (fase.tipo === 'verificando') {
    return (
      <main id="conteudo">
        <Carregando mensagem="Verificando a sessão…" />
      </main>
    );
  }
  if (fase.tipo === 'login') {
    return <Login aviso={fase.aviso} onEntrar={entrar} />;
  }
  return (
    <Painel key={fase.chave} cliente={cliente} sessao={fase.sessao} focarAoMontar={fase.vindoDoLogin} onSair={sair} />
  );
}
