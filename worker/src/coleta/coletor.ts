import { Registro, novoIdDeExecucao, nomeDaClasse } from "../registro.ts";
import type { DiagnosticoLogin } from "../registro.ts";
import { cargaPredominante, analisarPlanejamento } from "./parserPlanejamento.ts";
import { poroesEmJson, producaoEmJson } from "./consolidacao.ts";
import { BLOQUEIO_LOGIN_MS, BLOQUEIO_RESPOSTA_ILEGIVEL_MS, INTERVALO_LOGIN_MS } from "./estado.ts";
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
import type { Etapa, MotivoFalha, ResultadoExecucao, StatusFonte } from "./tipos.ts";

export const MAXIMO_VIAGENS_POR_EXECUCAO = 4;
export const LIMITE_PARA_NOVOS_DETALHES_MS = 40000;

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
  return erro instanceof FalhaSce ? erro : new FalhaSce("erro_interno", etapa, 0, { classe: nomeDaClasse(erro) });
}

function exigir<T>(valor: T | null): T {
  if (valor === null) {
    throw new FalhaSce("erro_interno", "armazenamento", 0, { classe: "TravaPerdida" });
  }
  return valor;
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
const MOTIVOS_SEM_LINHA_DE_FALHA: readonly MotivoFalha[] = ["sem_credencial", "login_em_espera"];

interface Rastro {
  requisicoes: number;
  login: boolean;
  painelMudou: boolean;
  leuEncerradas: boolean;
  cartoes: number | null;
  viagensDetalhe: string[];
  mudancas: number;
}

interface Desfecho {
  fonte: StatusFonte;
  resultado: ResultadoExecucao;
  motivo: MotivoFalha | null;
  etapa: Etapa | null;
  status: number;
  painelOk: boolean;
}

interface ResultadoDoCiclo {
  falhaNoDetalhe: FalhaSce | null;
}

interface Contexto {
  destino: DestinoDaColeta;
  deps: DependenciasDeRede;
  dono: string;
  registro: Registro;
  rastro: Rastro;
  comeco: number;
}

interface Sessao {
  cliente: ClienteSce;
  logins: () => number;
  entrar: (pagina?: Pagina) => Promise<void>;
  registrarDiagnostico: (menu: boolean | null) => void;
  verificar: (pagina: Pagina, marcadorMenu: string | null, etapa: Etapa, htmlDecodificado?: string) => string;
  tratar: (falha: FalhaSce) => Promise<void>;
}

function registrarFalha(registro: Registro, falha: FalhaSce): void {
  if (MOTIVOS_SEM_LINHA_DE_FALHA.includes(falha.motivo)) {
    return;
  }
  registro.falha({
    motivo: falha.motivo,
    etapa: falha.etapa,
    status: falha.status,
    classe: falha.classe,
    campo: falha.campo,
  });
}

function respostaIlegivel(falha: FalhaSce): boolean {
  return falha.motivo === "layout_mudou" && falha.etapa === "login_envio" && falha.campo === "resposta_login";
}

function bloqueiaLogin(falha: FalhaSce): boolean {
  return (
    falha.etapa === "login_envio" ||
    falha.motivo === "sem_sessao" ||
    falha.motivo === "login_recusado" ||
    (falha.motivo === "layout_mudou" && falha.etapa === "painel")
  );
}

async function ciclo(contexto: Contexto, credenciais: Credenciais, inicio: InicioDoCiclo): Promise<ResultadoDoCiclo> {
  const { destino, deps, dono, registro, rastro, comeco } = contexto;
  const cliente = new ClienteSce(deps, inicio.cookie, comeco);
  let logins = 0;
  let diagnostico: DiagnosticoLogin | null = null;
  const registrarDiagnostico = (menu: boolean | null): void => {
    if (diagnostico !== null) {
      registro.login(diagnostico, menu);
      diagnostico = null;
    }
  };
  const tratar = async (falha: FalhaSce): Promise<void> => {
    if (logins > 0 && bloqueiaLogin(falha)) {
      const ate = respostaIlegivel(falha) ? BLOQUEIO_RESPOSTA_ILEGIVEL_MS : BLOQUEIO_LOGIN_MS;
      await destino.bloquearLogin(dono, deps.relogio() + ate);
    }
  };
  const entrarNoSce = async (pagina?: Pagina): Promise<void> => {
    const agora = deps.relogio();
    const liberadoEm = Math.max(inicio.loginBloqueadoAte, inicio.loginEnviadoEm + INTERVALO_LOGIN_MS);
    if (logins >= 1 || agora < liberadoEm) {
      registro.aviso("login_em_espera", Math.max(liberadoEm, agora));
      throw new FalhaSce("login_em_espera", "login_formulario");
    }
    logins += 1;
    rastro.login = true;
    const atual = diagnosticoVazio();
    diagnostico = atual;
    try {
      await entrar(cliente, credenciais, agora, pagina, atual, async () => {
        if (!(await destino.registrarEnvioDeLogin(dono, deps.relogio()))) {
          throw new FalhaSce("erro_interno", "armazenamento", 0, { classe: "TravaPerdida" });
        }
      });
    } catch (erro) {
      if (erro instanceof FalhaSce && erro.etapa === "login_formulario" && erro.status > 0 && atual.getStatus === null) {
        atual.getStatus = erro.status;
      }
      registrarDiagnostico(null);
      cliente.limparCookie();
      throw erro;
    }
    await destino.salvarSessao(dono, cliente.cookie);
  };
  const verificar = (pagina: Pagina, marcadorMenu: string | null, etapa: Etapa, htmlDecodificado?: string): string => {
    const html = htmlDecodificado ?? decodificarLatin1(pagina.bytes);
    if (!eCaminhoDeLogin(pagina.caminho) && !paginaSemSessao(html, marcadorMenu)) {
      return html;
    }
    cliente.limparCookie();
    throw new FalhaSce("sem_sessao", etapa);
  };
  const sessao: Sessao = { cliente, logins: () => logins, entrar: entrarNoSce, registrarDiagnostico, verificar, tratar };
  try {
    return await executar(contexto, inicio, sessao);
  } catch (erro) {
    await tratar(comoFalha(erro, "ciclo"));
    throw erro;
  } finally {
    registrarDiagnostico(null);
    if (cliente.cookieMudou) {
      await destino.salvarSessao(dono, cliente.cookie);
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
  sessao.verificar(pagina, MARCADOR_MENU_ABERTO, "painel", html);
  return { pagina, html };
}

async function executar(contexto: Contexto, inicio: InicioDoCiclo, sessao: Sessao): Promise<ResultadoDoCiclo> {
  const { destino, dono, rastro } = contexto;
  const { pagina, html } = await lerPainelAberto(sessao);
  const hash = `${VERSAO_ANALISE}:${await resumo(pagina.bytes)}`;
  if (hash === inicio.hashPainel && inicio.resultadoPainel === "layout_mudou") {
    throw new FalhaSce("layout_mudou", "painel");
  }
  if (hash !== inicio.hashPainel || inicio.resultadoPainel !== "ok") {
    rastro.painelMudou = true;
    try {
      const cartoes = analisarPainel(html, MARCADOR_MENU_ABERTO, "painel");
      rastro.cartoes = cartoes.length;
      rastro.mudancas = exigir(await destino.aplicarPainel(dono, cartoes, hash));
    } catch (erro) {
      if (erro instanceof FalhaSce && erro.motivo === "layout_mudou") {
        await destino.marcarPainel(dono, "layout_mudou", hash);
      }
      throw erro;
    }
  }
  rastro.leuEncerradas = await lerEncerradas(contexto, sessao);
  return { falhaNoDetalhe: await lerDetalhes(contexto, sessao) };
}

async function lerEncerradas(contexto: Contexto, sessao: Sessao): Promise<boolean> {
  const { destino, deps, dono, registro } = contexto;
  const saidas = await destino.viagensSaidas();
  if (saidas.length === 0 || sessao.cliente.restante() < 1) {
    return false;
  }
  try {
    const pagina = await sessao.cliente.obter(CAMINHO_PAINEL_ENCERRADO, "painel_encerrado");
    const html = sessao.verificar(pagina, MARCADOR_MENU_ENCERRADO, "painel_encerrado");
    const cartoes = analisarPainel(html, MARCADOR_MENU_ENCERRADO, "painel_encerrado");
    await destino.aplicarEncerradas(dono, deps.relogio(), cartoes);
  } catch (erro) {
    const falha = comoFalha(erro, "painel_encerrado");
    await sessao.tratar(falha);
    registrarFalha(registro, falha);
  }
  return true;
}

async function lerDetalhes(contexto: Contexto, sessao: Sessao): Promise<FalhaSce | null> {
  const { destino, deps, dono, registro, rastro, comeco } = contexto;
  const { cliente } = sessao;
  while (rastro.viagensDetalhe.length < MAXIMO_VIAGENS_POR_EXECUCAO) {
    if (deps.relogio() - comeco >= LIMITE_PARA_NOVOS_DETALHES_MS) {
      registro.aviso("tempo_parede");
      return null;
    }
    if (cliente.restante() < 2) {
      registro.aviso("limite_requisicoes");
      return null;
    }
    const escolhida = await destino.proximoDetalhe(dono, deps.relogio(), cliente.restante() >= 3, rastro.viagensDetalhe);
    if (escolhida === null) {
      return null;
    }
    rastro.viagensDetalhe.push(escolhida.viagem);
    cliente.viagemEmLeitura = escolhida.viagem;
    try {
      sessao.verificar(await cliente.obter(caminhoDaViagem(escolhida.viagem, "viagem"), "viagem"), null, "viagem");
      let poroes: ReturnType<typeof analisarPlanejamento> = [];
      if (escolhida.tipo === "volume") {
        const planejamento = await cliente.obter(CAMINHO_PLANEJAMENTO, "planejamento");
        poroes = analisarPlanejamento(sessao.verificar(planejamento, null, "planejamento"));
      }
      const ternos = await cliente.obter(CAMINHO_TERNOS, "ternos");
      const producao = analisarTernos(sessao.verificar(ternos, null, "ternos"), new Date(deps.relogio()));
      await destino.gravarDetalhe(
        dono,
        deps.relogio(),
        escolhida.viagem,
        poroesEmJson(poroes),
        producaoEmJson(producao),
        cargaPredominante(poroes),
      );
    } catch (erro) {
      const falha = comoFalha(erro, "viagem");
      await sessao.tratar(falha);
      registrarFalha(registro, falha);
      return falha;
    } finally {
      cliente.viagemEmLeitura = null;
    }
  }
  return null;
}

function desfechoDeFalha(falha: FalhaSce): Desfecho {
  const layout = falha.motivo === "layout_mudou";
  return {
    fonte: layout ? "layout_mudou" : "falhou",
    resultado: layout ? "layout_mudou" : "falhou",
    motivo: falha.motivo,
    etapa: falha.etapa,
    status: falha.status,
    painelOk: false,
  };
}

async function rodar(contexto: Contexto, entrada: EntradaDeCredenciais, inicio: InicioDoCiclo): Promise<Desfecho> {
  const credenciais = credenciaisDe(entrada);
  if (credenciais === null) {
    return {
      fonte: "sem_credencial",
      resultado: "sem_credencial",
      motivo: "sem_credencial",
      etapa: "credencial",
      status: 0,
      painelOk: false,
    };
  }
  if (!credenciaisCodificaveis(credenciais)) {
    const falha = new FalhaSce("credencial_invalida", "credencial");
    registrarFalha(contexto.registro, falha);
    return desfechoDeFalha(falha);
  }
  try {
    const resultado = await ciclo(contexto, credenciais, inicio);
    const falha = resultado.falhaNoDetalhe;
    if (falha !== null) {
      const layout = falha.motivo === "layout_mudou";
      return {
        fonte: layout ? "layout_mudou" : "ok",
        resultado: layout ? "layout_mudou" : "falhou",
        motivo: falha.motivo,
        etapa: falha.etapa,
        status: falha.status,
        painelOk: true,
      };
    }
    const rastro = contexto.rastro;
    const semTrabalho = !rastro.painelMudou && !rastro.leuEncerradas && rastro.viagensDetalhe.length === 0;
    return {
      fonte: "ok",
      resultado: semTrabalho ? "sem_mudanca" : "ok",
      motivo: null,
      etapa: null,
      status: 0,
      painelOk: true,
    };
  } catch (erro) {
    const falha = comoFalha(erro, "ciclo");
    registrarFalha(contexto.registro, falha);
    return desfechoDeFalha(falha);
  }
}

export async function executarColeta(
  destino: DestinoDaColeta,
  entrada: EntradaDeCredenciais,
  deps: DependenciasDeRede = dependenciasPadrao(),
): Promise<StatusFonte | "ignorada"> {
  const execucao = novoIdDeExecucao();
  const registro = new Registro(execucao);
  const comeco = deps.relogio();
  const rastro: Rastro = {
    requisicoes: 0,
    login: false,
    painelMudou: false,
    leuEncerradas: false,
    cartoes: null,
    viagensDetalhe: [],
    mudancas: 0,
  };
  const observadas: DependenciasDeRede = {
    ...deps,
    observador: {
      requisicao: (info) => {
        rastro.requisicoes += 1;
        registro.requisicao(info);
      },
    },
  };
  const contexto: Contexto = { destino, deps: observadas, dono: execucao, registro, rastro, comeco };
  let desfecho: Desfecho = {
    fonte: "falhou",
    resultado: "falhou",
    motivo: "erro_interno",
    etapa: "ciclo",
    status: 0,
    painelOk: false,
  };
  let ignorada = false;
  let travaTomada = false;
  let falhasSeguidas: number | null = null;
  try {
    const inicio = await destino.iniciarCiclo(comeco, execucao);
    if (inicio.ignorada) {
      ignorada = true;
      registro.aviso("trava_ativa");
      desfecho = { fonte: "ok", resultado: "ignorada", motivo: null, etapa: null, status: 0, painelOk: false };
    } else {
      travaTomada = true;
      rastro.cartoes = inicio.cartoes;
      desfecho = await rodar(contexto, entrada, inicio);
      const fechamento = await destino.fecharCiclo(
        execucao,
        deps.relogio(),
        desfecho.fonte,
        desfecho.painelOk,
        desfecho.motivo,
        rastro.cartoes,
      );
      falhasSeguidas = desfecho.painelOk && fechamento === "fechado" ? 0 : inicio.falhasSeguidas + 1;
      if (fechamento === "corpo_grande") {
        const falha = new FalhaSce("layout_mudou", "armazenamento");
        registrarFalha(registro, falha);
        desfecho = desfechoDeFalha(falha);
      } else if (fechamento === "sem_trava") {
        const falha = new FalhaSce("erro_interno", "armazenamento", 0, { classe: "TravaPerdida" });
        registrarFalha(registro, falha);
        desfecho = desfechoDeFalha(falha);
      }
    }
  } catch (erro) {
    const falha = comoFalha(erro, "ciclo");
    registrarFalha(registro, falha);
    desfecho = desfechoDeFalha(falha);
  }
  const ms = Math.max(0, deps.relogio() - comeco);
  try {
    await destino.registrarExecucao({
      execucao,
      inicio: comeco,
      ms,
      resultado: desfecho.resultado,
      motivo: desfecho.motivo,
      etapa: desfecho.etapa,
      statusHttp: desfecho.status > 0 ? desfecho.status : null,
      requisicoes: rastro.requisicoes,
      login: rastro.login,
      painelMudou: rastro.painelMudou,
      cartoes: rastro.cartoes,
      viagensDetalhe: rastro.viagensDetalhe,
      mudancas: rastro.mudancas,
    });
  } catch (erro) {
    registrarFalha(registro, comoFalha(erro, "armazenamento"));
  }
  if (travaTomada) {
    try {
      await destino.liberarTrava(execucao);
    } catch (erro) {
      registrarFalha(registro, comoFalha(erro, "armazenamento"));
    }
  }
  registro.ciclo({
    resultado: desfecho.resultado,
    motivo: desfecho.motivo,
    etapa: desfecho.etapa,
    statusHttp: desfecho.status > 0 ? desfecho.status : null,
    ms,
    requisicoes: rastro.requisicoes,
    login: rastro.login,
    painelMudou: rastro.painelMudou,
    cartoes: rastro.cartoes,
    viagensDetalhe: rastro.viagensDetalhe,
    mudancas: rastro.mudancas,
    falhasSeguidas: ignorada ? null : falhasSeguidas,
  });
  return ignorada ? "ignorada" : desfecho.fonte;
}
