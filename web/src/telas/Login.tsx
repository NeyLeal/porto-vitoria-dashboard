import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { IconeNavio } from '../componentes/Icones';

interface Props {
  aviso: string | null;
  onEntrar: (usuario: string, senha: string) => Promise<string | null>;
}

export function Login({ aviso, onEntrar }: Props) {
  const [usuario, definirUsuario] = useState('');
  const [senha, definirSenha] = useState('');
  const [mostrar, definirMostrar] = useState(false);
  const [enviando, definirEnviando] = useState(false);
  const [erro, definirErro] = useState<string | null>(null);
  const emEnvio = useRef(false);
  const campoUsuario = useRef<HTMLInputElement>(null);

  useEffect(() => {
    campoUsuario.current?.focus();
  }, []);

  const enviar = (evento: SyntheticEvent<HTMLFormElement>): void => {
    evento.preventDefault();
    if (emEnvio.current) {
      return;
    }
    emEnvio.current = true;
    definirEnviando(true);
    definirErro(null);
    const digitado = senha;
    void onEntrar(usuario, digitado).then((mensagem) => {
      emEnvio.current = false;
      definirEnviando(false);
      definirSenha('');
      definirMostrar(false);
      if (mensagem !== null) {
        definirErro(mensagem);
        campoUsuario.current?.focus();
      }
    });
  };

  const mensagem = erro ?? aviso;

  return (
    <main className="login" id="conteudo">
      <div className="login-cartao">
        <div className="login-topo">
          <IconeNavio className="logo" />
          <h1>Painel do Porto de Vitória</h1>
        </div>
        <form method="post" noValidate onSubmit={enviar} aria-label="Entrar">
          <div className="campo">
            <label htmlFor="login-usuario">Usuário</label>
            <input
              ref={campoUsuario}
              id="login-usuario"
              name="usuario"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={64}
              aria-describedby={mensagem !== null ? 'login-mensagem' : undefined}
              value={usuario}
              onChange={(evento) => {
                definirUsuario(evento.target.value);
              }}
            />
          </div>
          <div className="campo">
            <label htmlFor="login-senha">Senha</label>
            <div className="campo-senha">
              <input
                id="login-senha"
                name="senha"
                type={mostrar ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={256}
                value={senha}
                onChange={(evento) => {
                  definirSenha(evento.target.value);
                }}
              />
              <button
                type="button"
                className="campo-senha-botao"
                aria-pressed={mostrar}
                onClick={() => {
                  definirMostrar((anterior) => !anterior);
                }}
              >
                {mostrar ? 'Ocultar senha' : 'Mostrar senha'}
              </button>
            </div>
          </div>
          {mensagem !== null && (
            <p id="login-mensagem" role="alert" className="login-erro">
              {mensagem}
            </p>
          )}
          <button type="submit" className="login-entrar" disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </main>
  );
}
