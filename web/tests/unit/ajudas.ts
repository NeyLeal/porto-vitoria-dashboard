import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export function botaoDaLista(rotulo: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${rotulo}`) });
}

export async function abrirLista(usuario: UserEvent, rotulo: string): Promise<HTMLElement> {
  await usuario.click(botaoDaLista(rotulo));
  return screen.getByRole('combobox', { name: `Pesquisar em ${rotulo}` });
}

export async function escolherNaLista(usuario: UserEvent, rotulo: string, opcao: string): Promise<void> {
  await abrirLista(usuario, rotulo);
  await usuario.click(screen.getByRole('option', { name: opcao }));
}

export async function pesquisarNaLista(usuario: UserEvent, rotulo: string, texto: string): Promise<void> {
  const pesquisa = await abrirLista(usuario, rotulo);
  await usuario.type(pesquisa, texto);
}
