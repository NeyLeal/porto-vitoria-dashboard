import { decodificarLatin1 } from "./html.ts";
import { eCaminhoDeLogin } from "./rede.ts";
import type { ClienteSce, Pagina, RespostaDeEnvio } from "./rede.ts";
import type { DiagnosticoLogin } from "../registro.ts";
import { CAMINHO_LOGIN, csrfValido, inicioScriptValido } from "./sce.ts";
import { FalhaSce } from "./tipos.ts";

const ASCII_IMPRIMIVEL = /^[\x20-\x7e]{0,256}$/;
const NAO_RESERVADO = /[A-Za-z0-9\-._~]/;
const MAXIMO_ATRIBUTO = 512;
const CAMPOS_OPCIONAIS = ["nmgp_url_saida", "nmgp_ancora", "nmgp_num_form", "nmgp_parms"] as const;

export interface Credenciais {
  usuario: string;
  senha: string;
}

export interface FormularioLogin {
  csrf: string;
  inicioScript: string;
  opcionais: Record<(typeof CAMPOS_OPCIONAIS)[number], string>;
}

export function credenciaisCodificaveis(credenciais: Credenciais): boolean {
  const pontos = (texto: string): boolean => {
    for (let indice = 0; indice < texto.length; indice += 1) {
      if (texto.charCodeAt(indice) > 0xff) {
        return false;
      }
    }
    return true;
  };
  return pontos(credenciais.usuario) && pontos(credenciais.senha);
}

export function codificarLatin1(valor: string): string {
  let saida = "";
  for (let indice = 0; indice < valor.length; indice += 1) {
    const codigo = valor.charCodeAt(indice);
    if (codigo > 0xff) {
      throw new FalhaSce("credencial_invalida", "credencial");
    }
    const letra = valor.charAt(indice);
    saida += NAO_RESERVADO.test(letra) ? letra : `%${codigo.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return saida;
}

function atributo(tag: string, nome: string): string | null {
  const alvo = ` ${nome}=`;
  const posicao = tag.indexOf(alvo);
  if (posicao === -1) {
    return null;
  }
  const aspas = tag.charAt(posicao + alvo.length);
  if (aspas !== '"' && aspas !== "'") {
    return null;
  }
  const inicio = posicao + alvo.length + 1;
  const fim = tag.indexOf(aspas, inicio);
  if (fim === -1 || fim - inicio > MAXIMO_ATRIBUTO) {
    return null;
  }
  return tag.slice(inicio, fim);
}

export function analisarFormulario(html: string): FormularioLogin {
  const campos = new Map<string, string>();
  let posicao = html.indexOf("<input");
  while (posicao !== -1) {
    const fim = html.indexOf(">", posicao);
    if (fim === -1) {
      break;
    }
    const tag = html.slice(posicao, fim);
    const nome = atributo(tag, "name");
    const valor = atributo(tag, "value");
    if (nome !== null && valor !== null && !campos.has(nome)) {
      campos.set(nome, valor);
    }
    posicao = html.indexOf("<input", fim);
  }
  const csrf = campos.get("csrf_token") ?? "";
  const inicioScript = campos.get("script_case_init") ?? "";
  if (!csrfValido(csrf)) {
    throw new FalhaSce("layout_mudou", "login_formulario", 0, { campo: "csrf_token" });
  }
  if (!inicioScriptValido(inicioScript)) {
    throw new FalhaSce("layout_mudou", "login_formulario", 0, { campo: "script_case_init" });
  }
  const opcionais = { nmgp_url_saida: "", nmgp_ancora: "", nmgp_num_form: "", nmgp_parms: "" };
  for (const chave of CAMPOS_OPCIONAIS) {
    const valor = campos.get(chave);
    opcionais[chave] = valor !== undefined && ASCII_IMPRIMIVEL.test(valor) ? valor : "";
  }
  return { csrf, inicioScript, opcionais };
}

export function corpoDoLogin(credenciais: Credenciais, formulario: FormularioLogin, momento: number): string {
  const argumentos = [
    credenciais.usuario,
    credenciais.senha,
    "",
    "1",
    formulario.opcionais.nmgp_url_saida,
    "alterar",
    formulario.opcionais.nmgp_ancora,
    formulario.opcionais.nmgp_num_form,
    formulario.opcionais.nmgp_parms,
    formulario.inicioScript,
    formulario.csrf,
  ];
  const partes = ["rs=ajax_Login_submit_form", "rst=", `rsrnd=${String(momento)}`];
  for (const argumento of argumentos) {
    partes.push(`rsargs[]=${codificarLatin1(argumento)}`);
  }
  return partes.join("&");
}

export interface RespostaDoLogin {
  json: boolean;
  redirInfo: boolean;
  aceito: boolean;
  resultado: string | null;
  erros: number;
  mensagem: string | null;
  chaves: string[];
}

const MAXIMO_RESPOSTA = 64 * 1024;
const PREFIXO_ENVELOPE = "var res = '";
const SUFIXO_ENVELOPE = "'; res;";
const PREFIXO_OPCIONAL = "+:";
const MAXIMO_MENSAGEM = 120;
const MAXIMO_CHAVES = 20;
const RESULTADO_VALIDO = /^[A-Za-z_]{1,16}$/;
const CHAVE_VALIDA = /^[A-Za-z_]{1,32}$/;
const ESCAPES_SIMPLES: Readonly<Record<string, string>> = {
  "\\": "\\",
  "'": "'",
  '"': '"',
  "/": "/",
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
};
const HEXADECIMAL = /^[0-9A-Fa-f]{4}$/;

export function respostaNaoLida(): RespostaDoLogin {
  return { json: false, redirInfo: false, aceito: false, resultado: null, erros: 0, mensagem: null, chaves: [] };
}

function desfazerEscape(corpo: string): string | null {
  let saida = "";
  let indice = 0;
  while (indice < corpo.length) {
    const letra = corpo.charAt(indice);
    if (letra === "'") {
      return null;
    }
    if (letra !== "\\") {
      saida += letra;
      indice += 1;
      continue;
    }
    const proxima = corpo.charAt(indice + 1);
    if (proxima === "") {
      return null;
    }
    if (proxima === "u") {
      const digitos = corpo.slice(indice + 2, indice + 6);
      if (!HEXADECIMAL.test(digitos)) {
        return null;
      }
      saida += String.fromCharCode(Number.parseInt(digitos, 16));
      indice += 6;
      continue;
    }
    const simples = Object.hasOwn(ESCAPES_SIMPLES, proxima) ? ESCAPES_SIMPLES[proxima] : undefined;
    if (simples === undefined) {
      return null;
    }
    saida += simples;
    indice += 2;
  }
  return saida;
}

function jsonDoTexto(texto: string): string | null {
  let alvo = texto.trim();
  if (alvo.startsWith(PREFIXO_OPCIONAL)) {
    alvo = alvo.slice(PREFIXO_OPCIONAL.length).trimStart();
  }
  if (alvo.startsWith(PREFIXO_ENVELOPE) && alvo.endsWith(SUFIXO_ENVELOPE)) {
    const fim = alvo.length - SUFIXO_ENVELOPE.length;
    if (fim < PREFIXO_ENVELOPE.length) {
      return null;
    }
    return desfazerEscape(alvo.slice(PREFIXO_ENVELOPE.length, fim));
  }
  const puro = texto.trim();
  return puro.startsWith("{") && puro.endsWith("}") ? puro : null;
}

export function sanitizarMensagem(bruta: string, usuario: string): string {
  let texto = bruta.replace(/\p{Cc}/gu, " ").replace(/\p{Cf}/gu, "").replace(/[<>]/g, " ");
  if (usuario !== "") {
    const protegido = usuario.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    texto = texto.replace(new RegExp(protegido, "giu"), "#");
  }
  return texto.replace(/[0-9]{4,}/g, "#").slice(0, MAXIMO_MENSAGEM);
}

function quantidadeDeErros(lista: unknown): number {
  if (Array.isArray(lista)) {
    return lista.length;
  }
  if (typeof lista === "object" && lista !== null) {
    return Object.keys(lista).length;
  }
  return typeof lista === "string" && lista !== "" ? 1 : 0;
}

function primeiraMensagem(lista: unknown): string | null {
  if (!Array.isArray(lista)) {
    return null;
  }
  for (const item of lista) {
    if (typeof item === "object" && item !== null) {
      const texto = (item as Record<string, unknown>)["msgText"];
      if (typeof texto === "string") {
        return texto;
      }
    }
  }
  return null;
}

export function analisarRespostaDoLogin(texto: string, usuario = ""): RespostaDoLogin {
  if (texto.length > MAXIMO_RESPOSTA) {
    return respostaNaoLida();
  }
  const corpo = jsonDoTexto(texto);
  if (corpo === null) {
    return respostaNaoLida();
  }
  let analisado: unknown;
  try {
    analisado = JSON.parse(corpo);
  } catch {
    return respostaNaoLida();
  }
  if (typeof analisado !== "object" || analisado === null || Array.isArray(analisado)) {
    return respostaNaoLida();
  }
  const objeto = analisado as Record<string, unknown>;
  const redirecionamento = objeto["redirInfo"];
  const redirInfo =
    typeof redirecionamento === "string"
      ? redirecionamento !== ""
      : typeof redirecionamento === "object" && redirecionamento !== null && Object.keys(redirecionamento).length > 0;
  const bruto = objeto["result"];
  const resultado = typeof bruto === "string" && RESULTADO_VALIDO.test(bruto) ? bruto : null;
  const erros = quantidadeDeErros(objeto["errList"]);
  const recusa = resultado === "ERROR" || erros > 0;
  const mensagemBruta = resultado === "ERROR" ? primeiraMensagem(objeto["errList"]) : null;
  const chaves = Object.keys(objeto)
    .filter((chave) => CHAVE_VALIDA.test(chave))
    .slice(0, MAXIMO_CHAVES);
  return {
    json: true,
    redirInfo,
    aceito: redirInfo || (!recusa && resultado !== null),
    resultado,
    erros,
    mensagem: mensagemBruta === null ? null : sanitizarMensagem(mensagemBruta, usuario),
    chaves,
  };
}

export function loginAceito(texto: string): boolean {
  return analisarRespostaDoLogin(texto).aceito;
}

export function diagnosticoVazio(): DiagnosticoLogin {
  return {
    getStatus: null,
    postStatus: null,
    cookie: false,
    redirInfo: false,
    json: false,
    tamanho: null,
    resultado: null,
    erros: 0,
    chaves: [],
    mensagem: null,
  };
}

export async function entrar(
  cliente: ClienteSce,
  credenciais: Credenciais,
  momento: number,
  paginaDoFormulario?: Pagina,
  diagnostico: DiagnosticoLogin = diagnosticoVazio(),
  antesDoEnvio?: () => Promise<void>,
): Promise<void> {
  const pagina = paginaDoFormulario ?? (await cliente.obter(CAMINHO_LOGIN, "login_formulario"));
  diagnostico.getStatus = 200;
  if (!eCaminhoDeLogin(pagina.caminho)) {
    throw new FalhaSce("layout_mudou", "login_formulario");
  }
  const formulario = analisarFormulario(decodificarLatin1(pagina.bytes));
  let resposta: RespostaDeEnvio;
  await antesDoEnvio?.();
  try {
    resposta = await cliente.enviar(CAMINHO_LOGIN, corpoDoLogin(credenciais, formulario, momento), "login_envio");
  } catch (erro) {
    if (erro instanceof FalhaSce && erro.status > 0) {
      diagnostico.postStatus = erro.status;
    }
    throw erro;
  }
  const analise = analisarRespostaDoLogin(resposta.texto, credenciais.usuario);
  diagnostico.postStatus = resposta.status;
  diagnostico.tamanho = resposta.texto.length;
  diagnostico.json = analise.json;
  diagnostico.redirInfo = analise.redirInfo;
  diagnostico.resultado = analise.resultado;
  diagnostico.erros = analise.erros;
  diagnostico.chaves = analise.chaves;
  diagnostico.mensagem = analise.mensagem;
  diagnostico.cookie = cliente.cookie !== null;
  if (!analise.json) {
    throw new FalhaSce("layout_mudou", "login_envio", resposta.status, { campo: "resposta_login" });
  }
  if (!analise.aceito || cliente.cookie === null) {
    throw new FalhaSce("login_recusado", "login_envio", resposta.status);
  }
}
