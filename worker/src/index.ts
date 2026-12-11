import type { Ambiente, MetaAcesso } from "./ambiente.ts";
import { Armazenamento } from "./armazenamento.ts";
import { executarColeta } from "./coleta/coletor.ts";
import {
  LIMITE_CORPO_BYTES,
  MAXIMO_SENHA,
  MAXIMO_USUARIO,
  NOME_ARMAZENAMENTO,
  PADRAO_DIAS_LOG,
  RETENCAO_LOG_DIAS,
} from "./constantes.ts";
import type { MotivoFalha } from "./coleta/tipos.ts";
import {
  LIMITE_FILA_BYTES,
  MENSAGEM_FILA_SEM_DADOS,
  conferirToken,
  corpoDaResposta,
  dataNoFuturoDemais,
  validarRemessa,
} from "./fila.ts";
import type { FilaGuardada } from "./fila.ts";
import { MENSAGENS, comCabecalhosDeSeguranca, erro, formatarData } from "./http.ts";
import { contarCaracteres, normalizarUsuario } from "./normalizar.ts";
import type { MotivoDaFila } from "./registro.ts";
import { MAXIMO_CONTADOR, Registro, inteiroLimitado, motivoConhecido, nomeDaClasse, novoIdDeExecucao } from "./registro.ts";
import { gastarHashSemUsuario, verificarSenha } from "./senha.ts";
import {
  cookieApagado,
  cookieDeSessao,
  criarSessao,
  importarChave,
  lerCookieSessao,
  verificarCookie,
} from "./sessao.ts";
import { ConfiguracaoInvalida, carregarUsuarios } from "./usuarios.ts";
import type { UsuarioCarregado } from "./usuarios.ts";

export { Armazenamento };

interface Autenticado {
  usuario: string;
  admin: boolean;
  exp: number;
}

type Tratador = (request: Request, env: Ambiente, url: URL) => Promise<Response>;

function armazenamentoDe(env: Ambiente): DurableObjectStub<Armazenamento> {
  return env.ARMAZENAMENTO.get(env.ARMAZENAMENTO.idFromName(NOME_ARMAZENAMENTO));
}

function metaDe(request: Request): MetaAcesso {
  return {
    ip: request.headers.get("CF-Connecting-IP"),
    navegador: request.headers.get("User-Agent"),
  };
}

function origemConfigurada(env: Ambiente): string {
  const origem: unknown = env.ORIGEM_PERMITIDA;
  if (typeof origem !== "string" || !URL.canParse(origem) || new URL(origem).origin !== origem) {
    throw new ConfiguracaoInvalida();
  }
  return origem;
}

type CorpoLido = { texto: string } | { problema: "grande" | "texto" };

async function lerCorpoComLimite(request: Request, limite: number): Promise<CorpoLido> {
  const declarado = request.headers.get("Content-Length");
  if (declarado !== null && Number(declarado) > limite) {
    return { problema: "grande" };
  }
  if (request.body === null) {
    return { texto: "" };
  }
  const leitor = (request.body as ReadableStream<Uint8Array>).getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) {
      break;
    }
    total += value.length;
    if (total > limite) {
      await leitor.cancel();
      return { problema: "grande" };
    }
    pedacos.push(value);
  }
  const juntos = new Uint8Array(total);
  let posicao = 0;
  for (const pedaco of pedacos) {
    juntos.set(pedaco, posicao);
    posicao += pedaco.length;
  }
  try {
    return { texto: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(juntos) };
  } catch {
    return { problema: "texto" };
  }
}

async function lerCorpoLimitado(request: Request): Promise<string | null> {
  const corpo = await lerCorpoComLimite(request, LIMITE_CORPO_BYTES);
  return "texto" in corpo ? corpo.texto : null;
}

function lerCredenciais(corpo: string): { usuario: string; senha: string } | null {
  let analisado: unknown;
  try {
    analisado = JSON.parse(corpo);
  } catch {
    return null;
  }
  if (typeof analisado !== "object" || analisado === null || Array.isArray(analisado)) {
    return null;
  }
  const { usuario, senha } = analisado as Record<string, unknown>;
  if (typeof usuario !== "string" || typeof senha !== "string") {
    return null;
  }
  const aparado = usuario.trim();
  const tamanhoUsuario = contarCaracteres(aparado);
  const tamanhoSenha = contarCaracteres(senha);
  if (
    tamanhoUsuario < 1 ||
    tamanhoUsuario > MAXIMO_USUARIO ||
    tamanhoSenha < 1 ||
    tamanhoSenha > MAXIMO_SENHA ||
    normalizarUsuario(aparado) === ""
  ) {
    return null;
  }
  return { usuario: aparado, senha };
}

async function autenticar(request: Request, env: Ambiente): Promise<Autenticado | null> {
  const chave = await importarChave(env.SESSAO_CHAVE);
  const valor = lerCookieSessao(request.headers.get("Cookie"));
  if (chave === null || valor === null) {
    return null;
  }
  const sessao = await verificarCookie(chave, valor, Date.now());
  if (sessao === null) {
    return null;
  }
  const usuario: UsuarioCarregado | undefined = carregarUsuarios(env.USUARIOS).get(sessao.usuario);
  if (usuario === undefined) {
    return null;
  }
  if (await armazenamentoDe(env).revogada(sessao.id)) {
    return null;
  }
  return { usuario: usuario.usuario, admin: usuario.admin, exp: sessao.exp };
}

const login: Tratador = async (request, env) => {
  const usuarios = carregarUsuarios(env.USUARIOS);
  const chave = await importarChave(env.SESSAO_CHAVE);
  if (chave === null) {
    throw new ConfiguracaoInvalida();
  }
  const corpo = await lerCorpoLimitado(request);
  const credenciais = corpo === null ? null : lerCredenciais(corpo);
  if (credenciais === null) {
    return erro(400, "entrada_invalida");
  }
  const nome = normalizarUsuario(credenciais.usuario);
  const meta = metaDe(request);
  const armazenamento = armazenamentoDe(env);
  const reserva = await armazenamento.reservar(nome, credenciais.usuario, meta);
  if (reserva.bloqueado) {
    return erro(429, "bloqueado", { cabecalhos: { "Retry-After": String(reserva.retryAfter) } });
  }
  const registro = usuarios.get(nome);
  const acertou =
    registro === undefined
      ? await gastarHashSemUsuario(credenciais.senha)
      : await verificarSenha(credenciais.senha, registro);
  await armazenamento.concluir(nome, acertou, credenciais.usuario, meta);
  if (!acertou || registro === undefined) {
    return erro(401, "credenciais_invalidas");
  }
  const { valorCookie } = await criarSessao(chave, registro.usuario, Date.now());
  return new Response(null, { status: 204, headers: { "Set-Cookie": cookieDeSessao(valorCookie) } });
};

const logout: Tratador = async (request, env) => {
  const cabecalhos = { "Set-Cookie": cookieApagado() };
  const chave = await importarChave(env.SESSAO_CHAVE);
  const valor = lerCookieSessao(request.headers.get("Cookie"));
  if (chave !== null && valor !== null) {
    const sessao = await verificarCookie(chave, valor, Date.now());
    if (sessao !== null) {
      await armazenamentoDe(env).sair(sessao.id, sessao.exp, sessao.usuario, metaDe(request));
    }
  }
  return new Response(null, { status: 204, headers: cabecalhos });
};

const sessaoAtual: Tratador = async (request, env) => {
  const autenticado = await autenticar(request, env);
  if (autenticado === null) {
    return erro(401, "sem_sessao");
  }
  return Response.json({
    usuario: autenticado.usuario,
    admin: autenticado.admin,
    expira_em: formatarData(autenticado.exp * 1000),
  });
};

function lerDias(url: URL): number | null {
  const valores = url.searchParams.getAll("dias");
  if (valores.length === 0) {
    return PADRAO_DIAS_LOG;
  }
  const valor = valores[0];
  if (valores.length > 1 || valor === undefined || !/^[1-9][0-9]?$/.test(valor)) {
    return null;
  }
  const dias = Number(valor);
  return dias <= RETENCAO_LOG_DIAS ? dias : null;
}

const acessos: Tratador = async (request, env, url) => {
  const autenticado = await autenticar(request, env);
  if (autenticado === null) {
    return erro(401, "sem_sessao");
  }
  if (!autenticado.admin) {
    return erro(403, "proibido");
  }
  const dias = lerDias(url);
  if (dias === null) {
    return erro(400, "entrada_invalida", { mensagem: "Informe dias entre 1 e 90." });
  }
  const linhas = await armazenamentoDe(env).listar(dias);
  return Response.json({
    acessos: linhas.map((linha) => ({
      em: formatarData(linha.em),
      usuario: linha.usuario,
      resultado: linha.resultado,
      ip: linha.ip,
      navegador: linha.navegador,
    })),
  });
};

const saude: Tratador = async (request, env) => {
  const autenticado = await autenticar(request, env);
  if (autenticado === null) {
    return erro(401, "sem_sessao");
  }
  if (!autenticado.admin) {
    return erro(403, "proibido");
  }
  return Response.json(await armazenamentoDe(env).saude(Date.now()));
};

async function respostaSemDados(env: Ambiente): Promise<Response> {
  let situacao: { motivo: MotivoFalha | null; falhas_seguidas: number; ultima_execucao: string | null } = {
    motivo: null,
    falhas_seguidas: 0,
    ultima_execucao: null,
  };
  try {
    const lida = await armazenamentoDe(env).situacaoSemDados();
    situacao = {
      motivo: motivoConhecido(lida.motivo),
      falhas_seguidas: inteiroLimitado(lida.falhas_seguidas, MAXIMO_CONTADOR) ?? 0,
      ultima_execucao: typeof lida.ultima_execucao === "string" ? lida.ultima_execucao : null,
    };
  } catch {
    void 0;
  }
  return Response.json({ erro: "sem_dados", mensagem: MENSAGENS.sem_dados, ...situacao }, { status: 503 });
}

const dadosAtuais: Tratador = async (request, env) => {
  const autenticado = await autenticar(request, env);
  if (autenticado === null) {
    return erro(401, "sem_sessao");
  }
  const corpo = await armazenamentoDe(env).agoraAtual();
  if (corpo === null) {
    return respostaSemDados(env);
  }
  return new Response(corpo, { headers: { "Content-Type": "application/json; charset=utf-8" } });
};

const receberFila: Tratador = async (request, env) => {
  const inicio = Date.now();
  const registro = new Registro(novoIdDeExecucao());
  const rejeitar = (motivo: MotivoDaFila, status: 400 | 401 | 413): Response => {
    registro.filaRejeitada(motivo, Date.now() - inicio);
    if (status === 401) {
      return erro(401, "sem_autorizacao");
    }
    return status === 413 ? erro(413, "corpo_grande") : erro(400, "entrada_invalida");
  };
  const token = await conferirToken(request.headers.get("Authorization"), env.FILA_TOKEN);
  if (token !== "ok") {
    if (token === "sem_configuracao") {
      registro.aviso("fila_sem_token");
    }
    return rejeitar("sem_autorizacao", 401);
  }
  const corpo = await lerCorpoComLimite(request, LIMITE_FILA_BYTES);
  if ("problema" in corpo) {
    return rejeitar(corpo.problema === "grande" ? "grande" : "json", corpo.problema === "grande" ? 413 : 400);
  }
  const validado = validarRemessa(corpo.texto);
  if ("motivo" in validado) {
    return rejeitar(validado.motivo, 400);
  }
  const { remessa } = validado;
  const agora = Date.now();
  if (dataNoFuturoDemais(remessa.geradoEm, agora)) {
    return rejeitar("futuro", 400);
  }
  await armazenamentoDe(env).guardarFila(
    {
      geradoTexto: remessa.geradoTexto,
      geradoEm: remessa.geradoEm,
      fontes: JSON.stringify(remessa.fontes),
      navios: JSON.stringify(remessa.navios),
    },
    agora,
  );
  registro.filaRecebida(remessa.navios.length, remessa.fontes, Date.now() - inicio);
  return new Response(null, { status: 204 });
};

const filaAtual: Tratador = async (request, env) => {
  const autenticado = await autenticar(request, env);
  if (autenticado === null) {
    return erro(401, "sem_sessao");
  }
  let guardada: FilaGuardada | null;
  try {
    guardada = await armazenamentoDe(env).filaAtual();
  } catch (falha) {
    new Registro(novoIdDeExecucao()).aviso("fila_leitura", null, nomeDaClasse(falha));
    return erro(500, "erro_interno");
  }
  if (guardada === null) {
    return erro(503, "sem_dados", { mensagem: MENSAGEM_FILA_SEM_DADOS });
  }
  return new Response(corpoDaResposta(guardada, Date.now(), formatarData), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};

interface Rota {
  metodo: "GET" | "POST";
  tratador: Tratador;
  semOrigem?: true;
}

const ROTAS = new Map<string, Rota>([
  ["/api/login", { metodo: "POST", tratador: login }],
  ["/api/logout", { metodo: "POST", tratador: logout }],
  ["/api/sessao", { metodo: "GET", tratador: sessaoAtual }],
  ["/api/acessos", { metodo: "GET", tratador: acessos }],
  ["/api/saude", { metodo: "GET", tratador: saude }],
  ["/api/agora", { metodo: "GET", tratador: dadosAtuais }],
  ["/api/fila", { metodo: "GET", tratador: filaAtual }],
  ["/api/interno/fila", { metodo: "POST", tratador: receberFila, semOrigem: true }],
]);

async function tratarApi(request: Request, env: Ambiente, url: URL): Promise<Response> {
  const rota = ROTAS.get(url.pathname);
  if (rota === undefined) {
    return erro(404, "nao_encontrado");
  }
  if (request.method !== rota.metodo) {
    return erro(405, "metodo_nao_permitido", { cabecalhos: { Allow: rota.metodo } });
  }
  if (request.method !== "GET" && rota.semOrigem !== true && request.headers.get("Origin") !== origemConfigurada(env)) {
    return erro(403, "origem_invalida");
  }
  return rota.tratador(request, env, url);
}

async function tratarSite(request: Request, env: Ambiente): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Método não permitido.", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Ambiente): Promise<Response> {
    const url = new URL(request.url);
    const api = url.pathname === "/api" || url.pathname.startsWith("/api/");
    try {
      const resposta = api ? await tratarApi(request, env, url) : await tratarSite(request, env);
      return comCabecalhosDeSeguranca(resposta, api);
    } catch {
      return comCabecalhosDeSeguranca(erro(500, "erro_interno"), true);
    }
  },
  async scheduled(_controle: ScheduledController, env: Ambiente): Promise<void> {
    const comeco = Date.now();
    try {
      await executarColeta(armazenamentoDe(env), { usuario: env.USUARIO_PORTO, senha: env.SENHA_PORTO });
    } catch (falha) {
      const registro = new Registro(novoIdDeExecucao());
      registro.falha({
        motivo: "erro_interno",
        etapa: "ciclo",
        status: 0,
        classe: nomeDaClasse(falha),
      });
      registro.ciclo({
        resultado: "falhou",
        motivo: "erro_interno",
        etapa: "ciclo",
        statusHttp: null,
        ms: Date.now() - comeco,
        requisicoes: 0,
        login: false,
        painelMudou: false,
        cartoes: null,
        viagensDetalhe: [],
        mudancas: 0,
        falhasSeguidas: null,
      });
    }
  },
} satisfies ExportedHandler<Ambiente>;
