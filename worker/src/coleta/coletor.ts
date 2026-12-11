import { registrarCiclo, registrarFalha } from "../registro.ts";
import { cargaPredominante, analisarPlanejamento } from "./parserPlanejamento.ts";
import { poroesEmJson, producaoEmJson } from "./consolidacao.ts";
import { BLOQUEIO_LOGIN_MS } from "./estado.ts";
import type { DestinoDaColeta, InicioDoCiclo } from "./estado.ts";
import { decodificarLatin1 } from "./html.ts";
import { credenciaisCodificaveis, entrar } from "./login.ts";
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

function exigirSessao(pagina: Pagina, etapa: Etapa): void {
  if (eCaminhoDeLogin(pagina.caminho)) {
    throw new FalhaSce("login_recusado", etapa);
  }
}

interface Resultado {
  painelOk: boolean;
  layoutNoDetalhe: boolean;
}

async function ciclo(
  destino: DestinoDaColeta,
  credenciais: Credenciais,
  inicio: InicioDoCiclo,
  deps: DependenciasDeRede,
): Promise<Resultado> {
  const cliente = new ClienteSce(deps, inicio.cookie);
  let logins = 0;
  const entrarNoSce = async (pagina?: Pagina): Promise<void> => {
    const agora = deps.relogio();
    if (logins >= 1 || agora < inicio.loginBloqueadoAte) {
      throw new FalhaSce("login_em_espera", "login_formulario");
    }
    logins += 1;
    try {
      await entrar(cliente, credenciais, agora, pagina);
    } catch (erro) {
      if (erro instanceof FalhaSce && (erro.motivo === "login_recusado" || erro.etapa === "login_envio")) {
        await destino.bloquearLogin(deps.relogio() + BLOQUEIO_LOGIN_MS);
      }
      throw erro;
    }
    await destino.salvarSessao(cliente.cookie);
  };
  try {
    return await executar(destino, inicio, deps, cliente, entrarNoSce);
  } finally {
    if (cliente.cookieMudou) {
      await destino.salvarSessao(cliente.cookie);
    }
  }
}

async function lerPainelAberto(
  cliente: ClienteSce,
  entrarNoSce: (pagina?: Pagina) => Promise<void>,
): Promise<Pagina> {
  if (cliente.cookie === null) {
    await entrarNoSce();
  }
  let pagina = await cliente.obter(CAMINHO_PAINEL_ABERTO, "painel");
  if (eCaminhoDeLogin(pagina.caminho)) {
    await entrarNoSce(pagina);
    pagina = await cliente.obter(CAMINHO_PAINEL_ABERTO, "painel");
    exigirSessao(pagina, "painel");
  }
  return pagina;
}

async function executar(
  destino: DestinoDaColeta,
  inicio: InicioDoCiclo,
  deps: DependenciasDeRede,
  cliente: ClienteSce,
  entrarNoSce: (pagina?: Pagina) => Promise<void>,
): Promise<Resultado> {
  const pagina = await lerPainelAberto(cliente, entrarNoSce);
  const hash = await resumo(pagina.bytes);
  if (hash === inicio.hashPainel && inicio.resultadoPainel === "layout_mudou") {
    throw new FalhaSce("layout_mudou", "painel");
  }
  if (hash !== inicio.hashPainel || inicio.resultadoPainel !== "ok") {
    try {
      const cartoes = analisarPainel(decodificarLatin1(pagina.bytes), "menuEmAnd", "painel");
      await destino.aplicarPainel(cartoes, hash);
    } catch (erro) {
      if (erro instanceof FalhaSce && erro.motivo === "layout_mudou") {
        await destino.marcarPainel("layout_mudou", hash);
      }
      throw erro;
    }
  }
  const resultado: Resultado = { painelOk: true, layoutNoDetalhe: false };
  const leuEncerradas = await lerEncerradas(destino, deps, cliente);
  if (!leuEncerradas && cliente.restante() >= 2) {
    resultado.layoutNoDetalhe = await lerDetalhe(destino, deps, cliente);
  }
  return resultado;
}

async function lerEncerradas(destino: DestinoDaColeta, deps: DependenciasDeRede, cliente: ClienteSce): Promise<boolean> {
  const saidas = await destino.viagensSaidas();
  if (saidas.length === 0 || cliente.restante() < 1) {
    return false;
  }
  try {
    const pagina = await cliente.obter(CAMINHO_PAINEL_ENCERRADO, "painel_encerrado");
    exigirSessao(pagina, "painel_encerrado");
    const cartoes = analisarPainel(decodificarLatin1(pagina.bytes), "menuEncerrado", "painel_encerrado");
    await destino.aplicarEncerradas(deps.relogio(), cartoes);
  } catch (erro) {
    registrarFalha(comoFalha(erro, "painel_encerrado"));
  }
  return true;
}

async function lerDetalhe(destino: DestinoDaColeta, deps: DependenciasDeRede, cliente: ClienteSce): Promise<boolean> {
  const agora = deps.relogio();
  const escolhida = await destino.proximoDetalhe(agora, cliente.restante() >= 3);
  if (escolhida === null) {
    return false;
  }
  try {
    exigirSessao(await cliente.obter(caminhoDaViagem(escolhida.viagem, "viagem"), "viagem"), "viagem");
    let poroes: ReturnType<typeof analisarPlanejamento> = [];
    if (escolhida.tipo === "volume") {
      const planejamento = await cliente.obter(CAMINHO_PLANEJAMENTO, "planejamento");
      exigirSessao(planejamento, "planejamento");
      poroes = analisarPlanejamento(decodificarLatin1(planejamento.bytes));
    }
    const ternos = await cliente.obter(CAMINHO_TERNOS, "ternos");
    exigirSessao(ternos, "ternos");
    const producao = analisarTernos(decodificarLatin1(ternos.bytes), new Date(deps.relogio()));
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
