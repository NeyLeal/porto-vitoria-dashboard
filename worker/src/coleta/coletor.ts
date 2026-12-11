import { registrarCiclo, registrarFalha, registrarLogin } from "../registro.ts";
import type { DiagnosticoLogin } from "../registro.ts";
import { cargaPredominante, analisarPlanejamento } from "./parserPlanejamento.ts";
import { poroesEmJson, producaoEmJson } from "./consolidacao.ts";
import { BLOQUEIO_LOGIN_MS } from "./estado.ts";
import type { DestinoDaColeta, InicioDoCiclo } from "./estado.ts";
import { decodificarLatin1 } from "./html.ts";
import { credenciaisCodificaveis, diagnosticoVazio, entrar } from "./login.ts";
import type { Credenciais } from "./login.ts";
import { analisarPainel } from "./parserPainel.ts";
import { analisarTernos } from "./parserTernos.ts";
import { ClienteSce, TIMEOUT_MS, eCaminhoDeLogin } from "./rede.ts";
import type { DependenciasDeRede, Pagina } from "./rede.ts";
import {
  CAMINHO_PAINEL_ABERTO,
  CAMINHO_PAINEL_ENCERRADO,
  CAMINHO_PLANEJAMENTO,
  CAMINHO_TERNOS,
  caminhoDaViagem,
} from "./sce.ts";
import { paginaSemSessao } from "./sessao.ts";
import { FalhaSce } from "./tipos.ts";
import type { Etapa, StatusFonte } from "./tipos.ts";

export interface EntradaDeCredenciais {
  usuario: string | undefined;
  senha: string | undefined;
}

export function dependenciasPadrao(): DependenciasDeRede {
  return {
    buscar: (url, init) => fetch(url, init),
    pausa: (milissegundos) =>
      new Promise<void>((resolver) => {
        setTimeout(resolver, milissegundos);
      }),
    relogio: () => Date.now(),
    timeoutMs: TIMEOUT_MS,
  };
}

function credenciaisDe(entrada: EntradaDeCredenciais): Credenciais | null {
  if (
    typeof entrada.usuario !== "string" ||
    typeof entrada.senha !== "string" ||
    entrada.usuario === "" ||
    entrada.senha === ""
  ) {
    return null;
  }
  return { usuario: entrada.usuario, senha: entrada.senha };
}

function comoFalha(erro: unknown, etapa: Etapa): FalhaSce {
  return erro instanceof FalhaSce ? erro : new FalhaSce("erro_interno", etapa);
}

async function resumo(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let saida = "";
  for (const byte of digest) {
    saida += byte.toString(16).padStart(2, "0");
  }
  return saida;
}

const MARCADOR_MENU_ABERTO = "menuEmAnd";
const MARCADOR_MENU_ENCERRADO = "menuEncerrado";
const VERSAO_ANALISE = "v2";

interface Resultado {
  painelOk: boolean;
  layoutNoDetalhe: boolean;
}

interface Sessao {
  cliente: ClienteSce;
  logins: () => number;
  entrar: (pagina?: Pagina) => Promise<void>;
  registrarDiagnostico: (menu: boolean | null) => void;
  verificar: (pagina: Pagina, marcadorMenu: string | null, etapa: Etapa, htmlDecodificado?: string) => Promise<string>;
}

async function ciclo(
  destino: DestinoDaColeta,
  credenciais: Credenciais,
  inicio: InicioDoCiclo,
  deps: DependenciasDeRede,
): Promise<Resultado> {
  const cliente = new ClienteSce(deps, inicio.cookie);
  let logins = 0;
  let diagnostico: DiagnosticoLogin | null = null;
  const registrarDiagnostico = (menu: boolean | null): void => {
    if (diagnostico !== null) {
      registrarLogin(diagnostico, menu);
      diagnostico = null;
    }
  };
  const bloquear = async (): Promise<void> => {
    await destino.bloquearLogin(deps.relogio() + BLOQUEIO_LOGIN_MS);
  };
  const entrarNoSce = async (pagina?: Pagina): Promise<void> => {
    const agora = deps.relogio();
    if (logins >= 1 || agora < inicio.loginBloqueadoAte) {
      throw new FalhaSce("login_em_espera", "login_formulario");
    }
    logins += 1;
    const atual = diagnosticoVazio();
    diagnostico = atual;
    try {
      await entrar(cliente, credenciais, agora, pagina, atual);
    } catch (erro) {
      if (erro instanceof FalhaSce && erro.etapa === "login_formulario" && erro.status > 0 && atual.getStatus === null) {
        atual.getStatus = erro.status;
      }
      registrarDiagnostico(null);
      cliente.limparCookie();
      if (erro instanceof FalhaSce && (erro.motivo === "login_recusado" || erro.etapa === "login_envio")) {
        await bloquear();
      }
      throw erro;
    }
    await destino.salvarSessao(cliente.cookie);
  };
  const verificar = async (pagina: Pagina, marcadorMenu: string | null, etapa: Etapa, htmlDecodificado?: string): Promise<string> => {
    const html = htmlDecodificado ?? decodificarLatin1(pagina.bytes);
    if (!eCaminhoDeLogin(pagina.caminho) && !paginaSemSessao(html, marcadorMenu)) {
      return html;
    }
    cliente.limparCookie();
    if (logins > 0) {
      await bloquear();
    }
    throw new FalhaSce("sem_sessao", etapa);
  };
  const sessao: Sessao = { cliente, logins: () => logins, entrar: entrarNoSce, registrarDiagnostico, verificar };
  try {
    return await executar(destino, inicio, deps, sessao);
  } finally {
    registrarDiagnostico(null);
    if (cliente.cookieMudou) {
      await destino.salvarSessao(cliente.cookie);
    }
  }
}

function semSessaoNaPagina(pagina: Pagina, html: string, marcadorMenu: string): boolean {
  return eCaminhoDeLogin(pagina.caminho) || paginaSemSessao(html, marcadorMenu);
}

async function lerPainelAberto(sessao: Sessao): Promise<{ pagina: Pagina; html: string }> {
  const { cliente } = sessao;
  if (cliente.cookie === null) {
    await sessao.entrar();
  }
  let pagina: Pagina;
  try {
    pagina = await cliente.obter(CAMINHO_PAINEL_ABERTO, "painel");
  } catch (erro) {
    sessao.registrarDiagnostico(null);
    throw erro;
  }
  let html = decodificarLatin1(pagina.bytes);
  if (sessao.logins() > 0) {
    sessao.registrarDiagnostico(html.includes(MARCADOR_MENU_ABERTO));
  }
  if (semSessaoNaPagina(pagina, html, MARCADOR_MENU_ABERTO) && sessao.logins() === 0) {
    cliente.limparCookie();
    await sessao.entrar(eCaminhoDeLogin(pagina.caminho) ? pagina : undefined);
    try {
      pagina = await cliente.obter(CAMINHO_PAINEL_ABERTO, "painel");
    } catch (erro) {
      sessao.registrarDiagnostico(null);
      throw erro;
    }
    html = decodificarLatin1(pagina.bytes);
    sessao.registrarDiagnostico(html.includes(MARCADOR_MENU_ABERTO));
  }
  await sessao.verificar(pagina, MARCADOR_MENU_ABERTO, "painel", html);
  return { pagina, html };
}

async function executar(
  destino: DestinoDaColeta,
  inicio: InicioDoCiclo,
  deps: DependenciasDeRede,
  sessao: Sessao,
): Promise<Resultado> {
  const { pagina, html } = await lerPainelAberto(sessao);
  const hash = `${VERSAO_ANALISE}:${await resumo(pagina.bytes)}`;
  if (hash === inicio.hashPainel && inicio.resultadoPainel === "layout_mudou") {
    throw new FalhaSce("layout_mudou", "painel");
  }
  if (hash !== inicio.hashPainel || inicio.resultadoPainel !== "ok") {
    try {
      const cartoes = analisarPainel(html, MARCADOR_MENU_ABERTO, "painel");
      await destino.aplicarPainel(cartoes, hash);
    } catch (erro) {
      if (erro instanceof FalhaSce && erro.motivo === "layout_mudou") {
        await destino.marcarPainel("layout_mudou", hash);
      }
      throw erro;
    }
  }
  const resultado: Resultado = { painelOk: true, layoutNoDetalhe: false };
  const leuEncerradas = await lerEncerradas(destino, deps, sessao);
  if (!leuEncerradas && sessao.cliente.restante() >= 2) {
    resultado.layoutNoDetalhe = await lerDetalhe(destino, deps, sessao);
  }
  return resultado;
}

async function lerEncerradas(destino: DestinoDaColeta, deps: DependenciasDeRede, sessao: Sessao): Promise<boolean> {
  const saidas = await destino.viagensSaidas();
  if (saidas.length === 0 || sessao.cliente.restante() < 1) {
    return false;
  }
  try {
    const pagina = await sessao.cliente.obter(CAMINHO_PAINEL_ENCERRADO, "painel_encerrado");
    const html = await sessao.verificar(pagina, MARCADOR_MENU_ENCERRADO, "painel_encerrado");
    const cartoes = analisarPainel(html, MARCADOR_MENU_ENCERRADO, "painel_encerrado");
    await destino.aplicarEncerradas(deps.relogio(), cartoes);
  } catch (erro) {
    registrarFalha(comoFalha(erro, "painel_encerrado"));
  }
  return true;
}

async function lerDetalhe(destino: DestinoDaColeta, deps: DependenciasDeRede, sessao: Sessao): Promise<boolean> {
  const { cliente } = sessao;
  const agora = deps.relogio();
  const escolhida = await destino.proximoDetalhe(agora, cliente.restante() >= 3);
  if (escolhida === null) {
    return false;
  }
  try {
    await sessao.verificar(await cliente.obter(caminhoDaViagem(escolhida.viagem, "viagem"), "viagem"), null, "viagem");
    let poroes: ReturnType<typeof analisarPlanejamento> = [];
    if (escolhida.tipo === "volume") {
      const planejamento = await cliente.obter(CAMINHO_PLANEJAMENTO, "planejamento");
      poroes = analisarPlanejamento(await sessao.verificar(planejamento, null, "planejamento"));
    }
    const ternos = await cliente.obter(CAMINHO_TERNOS, "ternos");
    const producao = analisarTernos(await sessao.verificar(ternos, null, "ternos"), new Date(deps.relogio()));
    await destino.gravarDetalhe(
      deps.relogio(),
      escolhida.viagem,
      poroesEmJson(poroes),
      producaoEmJson(producao),
      cargaPredominante(poroes),
    );
    return false;
  } catch (erro) {
    const falha = comoFalha(erro, "viagem");
    registrarFalha(falha);
    return falha.motivo === "layout_mudou";
  }
}

export async function executarColeta(
  destino: DestinoDaColeta,
  entrada: EntradaDeCredenciais,
  deps: DependenciasDeRede = dependenciasPadrao(),
): Promise<StatusFonte> {
  const comeco = deps.relogio();
  const inicio = await destino.iniciarCiclo(comeco);
  const credenciais = credenciaisDe(entrada);
  let fonte: StatusFonte = "ok";
  let painelOk = false;
  if (credenciais === null) {
    fonte = "sem_credencial";
  } else if (!credenciaisCodificaveis(credenciais)) {
    registrarFalha(new FalhaSce("credencial_invalida", "credencial"));
    fonte = "falhou";
  } else {
    try {
      const resultado = await ciclo(destino, credenciais, inicio, deps);
      painelOk = resultado.painelOk;
      fonte = resultado.layoutNoDetalhe ? "layout_mudou" : "ok";
    } catch (erro) {
      const falha = comoFalha(erro, "ciclo");
      registrarFalha(falha);
      fonte = falha.motivo === "layout_mudou" ? "layout_mudou" : "falhou";
    }
  }
  const fechado = await destino.fecharCiclo(deps.relogio(), fonte, painelOk);
  if (!fechado) {
    fonte = "layout_mudou";
    registrarFalha(new FalhaSce("layout_mudou", "armazenamento"));
  }
  registrarCiclo(fonte, deps.relogio() - comeco);
  return fonte;
}
