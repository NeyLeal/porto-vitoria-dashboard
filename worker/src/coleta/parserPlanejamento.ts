import { entre } from "./html.ts";
import { inteiroComPonto, textoSeguro } from "./texto.ts";
import { FalhaSce } from "./tipos.ts";
import type { Porao } from "./tipos.ts";

export const MAXIMO_POROES = 30;

function campo(html: string, nome: string, numero: number): string | null {
  const trecho = entre(html, 0, `id="id_sc_field_${nome}_${String(numero)}">`, "</span>");
  return trecho === null ? null : trecho.valor;
}

export function analisarPlanejamento(html: string): Porao[] {
  const poroes: Porao[] = [];
  for (let numero = 1; numero <= MAXIMO_POROES + 1; numero += 1) {
    const bruto = campo(html, "porao", numero);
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
      portoDestino: textoSeguro(campo(html, "porto", numero) ?? ""),
      carga: textoSeguro(campo(html, "carga", numero) ?? ""),
      planejadoKg: inteiroComPonto(campo(html, "peso", numero) ?? ""),
      conferidoKg: inteiroComPonto(campo(html, "pesoconf", numero) ?? ""),
      saldoKg: inteiroComPonto(campo(html, "pesosaldo", numero) ?? ""),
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
