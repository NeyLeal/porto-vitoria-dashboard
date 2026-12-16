import { fimDaTag, proximoAtributo } from "./html.ts";
import { inteiroComPonto, inteiroComSinal, textoSeguro } from "./texto.ts";
import { FalhaSce } from "./tipos.ts";
import type { Porao } from "./tipos.ts";

export const MAXIMO_POROES = 30;

const PREFIXO_CAMPO = "id_sc_field_";
const MAXIMO_CAMPOS = 400;
const MAXIMO_CONTEUDO_CAMPO = 400;
const FECHA_CAMPO = "</span>";

type Campos = Map<string, string>;

function indexarCampos(html: string): Campos {
  const campos: Campos = new Map();
  let candidatos = 0;
  let atributo = proximoAtributo(html, 0, "id");
  while (atributo !== null) {
    if (atributo.valor.startsWith(PREFIXO_CAMPO) && !campos.has(atributo.valor)) {
      candidatos += 1;
      if (candidatos > MAXIMO_CAMPOS) {
        throw new FalhaSce("layout_mudou", "planejamento");
      }
      const depois = fimDaTag(html, atributo.fim);
      if (depois !== null) {
        const fim = html.slice(depois, depois + MAXIMO_CONTEUDO_CAMPO + FECHA_CAMPO.length).indexOf(FECHA_CAMPO);
        if (fim !== -1) {
          campos.set(atributo.valor, html.slice(depois, depois + fim));
        }
      }
    }
    atributo = proximoAtributo(html, atributo.fim, "id");
  }
  return campos;
}

export function analisarPlanejamento(html: string): Porao[] {
  const poroes: Porao[] = [];
  const campos = indexarCampos(html);
  const campo = (nome: string, numero: number): string | null =>
    campos.get(`${PREFIXO_CAMPO}${nome}_${String(numero)}`) ?? null;
  for (let numero = 1; numero <= MAXIMO_POROES + 1; numero += 1) {
    const bruto = campo("porao", numero);
    if (bruto === null) {
      break;
    }
    if (numero > MAXIMO_POROES) {
      throw new FalhaSce("layout_mudou", "planejamento");
    }
    const porao = textoSeguro(bruto);
    if (porao === null) {
      continue;
    }
    poroes.push({
      porao,
      portoDestino: textoSeguro(campo("porto", numero) ?? ""),
      carga: textoSeguro(campo("carga", numero) ?? ""),
      planejadoKg: inteiroComPonto(campo("peso", numero) ?? ""),
      conferidoKg: inteiroComPonto(campo("pesoconf", numero) ?? ""),
      saldoKg: inteiroComSinal(campo("pesosaldo", numero) ?? ""),
    });
  }
  if (poroes.length === 0 && !(html.includes("Registros n") && html.includes("encontrados"))) {
    throw new FalhaSce("layout_mudou", "planejamento");
  }
  return poroes;
}

export function cargaPredominante(poroes: readonly Porao[]): string | null {
  const contagem = new Map<string, number>();
  for (const porao of poroes) {
    if (porao.carga !== null) {
      contagem.set(porao.carga, (contagem.get(porao.carga) ?? 0) + 1);
    }
  }
  let melhor: string | null = null;
  let maior = 0;
  for (const [carga, vezes] of contagem) {
    if (vezes > maior) {
      melhor = carga;
      maior = vezes;
    }
  }
  return melhor;
}
