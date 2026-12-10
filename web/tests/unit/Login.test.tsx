import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Login } from '../../src/telas/Login';
import { SENHA_FICTICIA, USUARIO_FICTICIO } from '../fixtures/dados';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

function campoSenha(): HTMLInputElement {
  return screen.getByLabelText('Senha');
}

async function preencher(usuario: ReturnType<typeof userEvent.setup>): Promise<void> {
  await usuario.type(screen.getByLabelText('Usuário'), USUARIO_FICTICIO);
  await usuario.type(campoSenha(), SENHA_FICTICIA);
}

describe('Login', () => {
  it('é um formulário POST sem validação do navegador, com campos de credencial e foco no usuário', () => {
    render(<Login aviso={null} onEntrar={vi.fn()} />);
    const formulario = screen.getByRole('form', { name: 'Entrar' });
    expect(formulario).toHaveAttribute('method', 'post');
    expect(formulario).toHaveAttribute('novalidate');
    expect(screen.getByLabelText('Usuário')).toHaveAttribute('autocomplete', 'username');
    expect(campoSenha()).toHaveAttribute('autocomplete', 'current-password');
    expect(campoSenha()).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Usuário')).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('o botão de mostrar senha não envia o formulário e alterna o tipo do campo', async () => {
    const onEntrar = vi.fn(() => Promise.resolve(null));
    render(<Login aviso={null} onEntrar={onEntrar} />);
    const usuario = userEvent.setup();
    const botao = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(botao).toHaveAttribute('type', 'button');
    await usuario.click(botao);
    expect(campoSenha()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(campoSenha()).toHaveAttribute('type', 'password');
    expect(onEntrar).not.toHaveBeenCalled();
  });

  it('envia usuário e senha uma única vez enquanto aguarda a resposta', async () => {
    let concluir: (mensagem: string | null) => void = () => undefined;
    const onEntrar = vi.fn(
      () =>
        new Promise<string | null>((resolver) => {
          concluir = resolver;
        }),
    );
    render(<Login aviso={null} onEntrar={onEntrar} />);
    const usuario = userEvent.setup();
    await preencher(usuario);
    const entrar = screen.getByRole('button', { name: 'Entrar' });
    await usuario.click(entrar);
    await usuario.click(entrar);
    await usuario.type(campoSenha(), '{Enter}');
    expect(onEntrar).toHaveBeenCalledTimes(1);
    expect(onEntrar).toHaveBeenCalledWith(USUARIO_FICTICIO, SENHA_FICTICIA);
    expect(screen.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
    concluir(null);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Entrar' })).not.toBeDisabled();
    });
  });

  it.each([
    'Usuário ou senha inválidos.',
    'Muitas tentativas. Tente de novo em 15 minutos.',
    'Informe usuário e senha.',
    'Não foi possível conectar. Tente de novo.',
  ])('mostra a mensagem %s num alerta, limpa a senha e volta o foco ao usuário', async (mensagem) => {
    render(<Login aviso={null} onEntrar={() => Promise.resolve(mensagem)} />);
    const usuario = userEvent.setup();
    await preencher(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem);
    expect(campoSenha()).toHaveValue('');
    expect(campoSenha()).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Usuário')).toHaveFocus();
    expect(document.body.innerHTML).not.toContain(SENHA_FICTICIA);
  });

  it('limpa a senha mesmo quando o login dá certo', async () => {
    render(<Login aviso={null} onEntrar={() => Promise.resolve(null)} />);
    const usuario = userEvent.setup();
    await preencher(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => {
      expect(campoSenha()).toHaveValue('');
    });
  });

  it('mostra o aviso recebido, como texto', () => {
    render(<Login aviso="<b>Sua sessão expirou.</b>" onEntrar={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('<b>Sua sessão expirou.</b>');
    expect(document.querySelector('.login-erro b')).toBeNull();
  });

  it('nunca grava a senha em armazenamento, console ou endereço', async () => {
    const espioes = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'debug'),
    ];
    render(<Login aviso={null} onEntrar={() => Promise.resolve('Usuário ou senha inválidos.')} />);
    const usuario = userEvent.setup();
    await preencher(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('alert');
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain(SENHA_FICTICIA);
    expect(JSON.stringify(Object.entries(window.sessionStorage))).not.toContain(SENHA_FICTICIA);
    expect(document.cookie).not.toContain(SENHA_FICTICIA);
    expect(window.location.href).not.toContain(SENHA_FICTICIA);
    expect(window.location.href).not.toContain('senha');
    for (const espiao of espioes) {
      expect(JSON.stringify(espiao.mock.calls)).not.toContain(SENHA_FICTICIA);
    }
  });
});
