export const LIMITE_FILA_BYTES = 1048576;
export const MINIMO_CARACTERES_FILA_TOKEN = 32;
export const MAXIMO_NAVIOS_FILA = 500;
export const MAXIMO_CARGAS_FILA = 20;
export const MAXIMO_TEXTO_FILA = 200;
export const MAXIMO_COMPRIMENTO_FILA = 500;
export const MAXIMO_QUANTIDADE_FILA = 1000000000;
export const FUTURO_PERMITIDO_MS = 600000;
export const FILA_DESATUALIZADA_MS = 5400000;
export const MENSAGEM_FILA_SEM_DADOS = "A fila ainda não foi recebida. Tente em alguns minutos.";

export const FONTES_DA_FILA = ["barra", "esperados", "lineup"] as const;
const STATUS_DA_FONTE = ["ok", "falhou"] as const;
const SITUACOES = ["na_barra", "esperado"] as const;
const OPERACOES = ["embarque", "desembarque"] as const;

const CHAVES_RAIZ = ["versao", "gerado_em", "fontes", "navios"] as const;
const CHAVES_NAVIO = [
  "navio",
  "situacao",
  "chegada_barra",
  "eta",
  "agencia",
  "operador",
  "terminal",
  "berco",
  "bandeira",
  "comprimento_m",
  "calado_chegada",
  "duv",
  "programacao",
  "cargas",
] as const;
const CHAVES_CARGA = ["operacao", "mercadoria", "embalagem", "quantidade", "unidade"] as const;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const CARACTERE_PROIBIDO = /[\p{Cc}\p{Cf}]/u;
const CABECALHO_BEARER = /^Bearer ([\x21-\x7e]{1,512})$/;

export type StatusFonteFila = (typeof STATUS_DA_FONTE)[number];

export interface CargaDaFila {
  operacao: string | null;
  mercadoria: string | null;
  embalagem: string | null;
  quantidade: number | null;
  unidade: string | null;
}

export interface NavioDaFila {
  navio: string | null;
  situacao: string;
  chegada_barra: string | null;
  eta: string | null;
  agencia: string | null;
  operador: string | null;
  terminal: string | null;
  berco: string | null;
  bandeira: string | null;
  comprimento_m: number | null;
  calado_chegada: string | null;
  duv: string | null;
  programacao: string | null;
  cargas: CargaDaFila[];
}

export interface RemessaValida {
  geradoEm: number;
  geradoTexto: string;
  fontes: Record<(typeof FONTES_DA_FILA)[number], StatusFonteFila>;
  navios: NavioDaFila[];
}

export type FilaGuardada = {
  gerado_texto: string;
  gerado_em: number;
  recebido_em: number;
  fontes: string;
  navios: string;
};

class FormatoRecusado extends Error {}

function recusar(): never {
  throw new FormatoRecusado();
}

function objeto(valor: unknown): Record<string, unknown> {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return recusar();
  }
  return valor as Record<string, unknown>;
}

function chavesExatas(valor: Record<string, unknown>, chaves: readonly string[]): void {
  const presentes = Object.keys(valor);
  if (presentes.length !== chaves.length || !chaves.every((chave) => Object.hasOwn(valor, chave))) {
    recusar();
  }
}

function lista(valor: unknown, maximo: number): unknown[] {
  if (!Array.isArray(valor) || valor.length > maximo) {
    return recusar();
  }
  return valor as unknown[];
}

function textoObrigatorio(valor: unknown): string {
  if (typeof valor !== "string" || CARACTERE_PROIBIDO.test(valor) || Array.from(valor).length > MAXIMO_TEXTO_FILA) {
    return recusar();
  }
  return valor;
}

function texto(valor: unknown): string | null {
  return valor === null ? null : textoObrigatorio(valor);
}

function numero(valor: unknown, maximo: number): number | null {
  if (valor === null) {
    return null;
  }
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > maximo) {
    return recusar();
  }
  return valor;
}

function dataIso(valor: unknown): string {
  if (typeof valor !== "string" || !DATA_ISO.test(valor) || !Number.isFinite(Date.parse(valor))) {
    return recusar();
  }
  return valor;
}

function dataOuNula(valor: unknown): string | null {
  return valor === null ? null : dataIso(valor);
}

function escolha<T extends string>(valor: unknown, opcoes: readonly T[]): T {
  if (typeof valor !== "string" || !(opcoes as readonly string[]).includes(valor)) {
    return recusar();
  }
  return valor as T;
}

function carga(valor: unknown): CargaDaFila {
  const origem = objeto(valor);
  chavesExatas(origem, CHAVES_CARGA);
  return {
    operacao: origem["operacao"] === null ? null : escolha(origem["operacao"], OPERACOES),
    mercadoria: texto(origem["mercadoria"]),
    embalagem: texto(origem["embalagem"]),
    quantidade: numero(origem["quantidade"], MAXIMO_QUANTIDADE_FILA),
    unidade: texto(origem["unidade"]),
  };
}

function navio(valor: unknown): NavioDaFila {
  const origem = objeto(valor);
  chavesExatas(origem, CHAVES_NAVIO);
  return {
    navio: texto(origem["navio"]),
    situacao: escolha(origem["situacao"], SITUACOES),
    chegada_barra: dataOuNula(origem["chegada_barra"]),
    eta: dataOuNula(origem["eta"]),
    agencia: texto(origem["agencia"]),
    operador: texto(origem["operador"]),
    terminal: texto(origem["terminal"]),
    berco: texto(origem["berco"]),
    bandeira: texto(origem["bandeira"]),
    comprimento_m: numero(origem["comprimento_m"], MAXIMO_COMPRIMENTO_FILA),
    calado_chegada: texto(origem["calado_chegada"]),
    duv: texto(origem["duv"]),
    programacao: texto(origem["programacao"]),
    cargas: lista(origem["cargas"], MAXIMO_CARGAS_FILA).map(carga),
  };
}

function fontes(valor: unknown): RemessaValida["fontes"] {
  const origem = objeto(valor);
  chavesExatas(origem, FONTES_DA_FILA);
  return {
    barra: escolha(origem["barra"], STATUS_DA_FONTE),
    esperados: escolha(origem["esperados"], STATUS_DA_FONTE),
    lineup: escolha(origem["lineup"], STATUS_DA_FONTE),
  };
}

export type ResultadoDaValidacao = { remessa: RemessaValida } | { motivo: "json" | "formato" };

export function validarRemessa(corpo: string): ResultadoDaValidacao {
  let analisado: unknown;
  try {
    analisado = JSON.parse(corpo);
  } catch {
    return { motivo: "json" };
  }
  try {
    const origem = objeto(analisado);
    chavesExatas(origem, CHAVES_RAIZ);
    if (origem["versao"] !== 1) {
      return recusar();
    }
    const geradoTexto = dataIso(origem["gerado_em"]);
    return {
      remessa: {
        geradoEm: Date.parse(geradoTexto),
        geradoTexto,
        fontes: fontes(origem["fontes"]),
        navios: lista(origem["navios"], MAXIMO_NAVIOS_FILA).map(navio),
      },
    };
  } catch {
    return { motivo: "formato" };
  }
}
export function dataNoFuturoDemais(geradoEm: number, agora: number): boolean {
  return geradoEm > agora + FUTURO_PERMITIDO_MS;
}

export type ResultadoDoToken = "ok" | "recusado" | "sem_configuracao";

async function resumo(valor: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
}

export async function conferirToken(cabecalho: string | null, segredo: unknown): Promise<ResultadoDoToken> {
  if (typeof segredo !== "string" || segredo.length < MINIMO_CARACTERES_FILA_TOKEN) {
    return "sem_configuracao";
  }
  const encontrado = CABECALHO_BEARER.exec(cabecalho ?? "");
  const [enviado, esperado] = await Promise.all([resumo(encontrado?.[1] ?? ""), resumo(segredo)]);
  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("fila-vports-comparacao"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const assinatura = await crypto.subtle.sign("HMAC", chave, esperado);
  const confere = await crypto.subtle.verify("HMAC", chave, assinatura, enviado);
  return confere && encontrado !== null ? "ok" : "recusado";
}

export function corpoDaResposta(fila: FilaGuardada, agora: number, formatar: (ms: number) => string): string {
  const desatualizada = agora - fila.recebido_em > FILA_DESATUALIZADA_MS;
  return `{"versao":1,"gerado_em":${JSON.stringify(fila.gerado_texto)},"recebido_em":${JSON.stringify(
    formatar(fila.recebido_em),
  )},"desatualizada":${String(desatualizada)},"fontes":${fila.fontes},"navios":${fila.navios}}`;
}
