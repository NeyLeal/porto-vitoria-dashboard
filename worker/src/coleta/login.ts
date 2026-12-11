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
}

export function analisarRespostaDoLogin(texto: string): RespostaDoLogin {
  const inicio = texto.indexOf("{");
  const fim = texto.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) {
    return { json: false, redirInfo: false };
  }
  let analisado: unknown;
  try {
    analisado = JSON.parse(texto.slice(inicio, fim + 1));
  } catch {
    return { json: false, redirInfo: false };
  }
  if (typeof analisado !== "object" || analisado === null) {
    return { json: false, redirInfo: false };
  }
  const redirecionamento = (analisado as Record<string, unknown>)["redirInfo"];
  if (typeof redirecionamento === "string") {
    return { json: true, redirInfo: redirecionamento !== "" };
  }
  return {
    json: true,
    redirInfo:
      typeof redirecionamento === "object" && redirecionamento !== null && Object.keys(redirecionamento).length > 0,
  };
}

export function loginAceito(texto: string): boolean {
  return analisarRespostaDoLogin(texto).redirInfo;
}

export function diagnosticoVazio(): DiagnosticoLogin {
  return { getStatus: null, postStatus: null, cookie: false, redirInfo: false, json: false, tamanho: null };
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
  const analise = analisarRespostaDoLogin(resposta.texto);
  diagnostico.postStatus = resposta.status;
  diagnostico.tamanho = resposta.texto.length;
  diagnostico.json = analise.json;
  diagnostico.redirInfo = analise.redirInfo;
  diagnostico.cookie = cliente.cookie !== null;
  if (!analise.redirInfo || cliente.cookie === null) {
    throw new FalhaSce("login_recusado", "login_envio", resposta.status);
  }
}
