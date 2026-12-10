import { describe, expect, it, vi } from "vitest";
import {
  BASE,
  FONTES,
  LIMITE_BYTES,
  LIMITE_PARSE_BYTES,
  TENTATIVAS,
  USER_AGENT,
  baixar,
  decodificar,
} from "../../src/coleta/fontes.ts";
import type { Buscar, DependenciasDeRede } from "../../src/coleta/fontes.ts";
import { QUANTIDADE_FONTES } from "../../src/coleta/estado.ts";
import { FonteIndisponivel, LayoutMudou } from "../../src/coleta/tipos.ts";
import {
  MAXIMO_AGORA_BYTES,
  MAXIMO_BERCOS,
  MAXIMO_EVENTOS_AGENDA,
  MAXIMO_LINHAS_LINEUP,
  MAXIMO_NAVIOS_PCN,
  cabeNoLimite,
  validarAgenda,
  validarBercos,
  validarLineup,
  validarPaginaPcn,
} from "../../src/coleta/validacao.ts";
import type { Berco, EventoAgenda, NavioLineup, NavioPcn } from "../../src/coleta/tipos.ts";

const URL_QUALQUER = `${BASE}/x`;

function rede(buscar: Buscar, timeoutMs = 1000): DependenciasDeRede & { pausa: ReturnType<typeof vi.fn> } {
  return { buscar, pausa: vi.fn(() => Promise.resolve()), timeoutMs };
}

function resposta(corpo: ConstructorParameters<typeof Response>[0], init: ResponseInit = {}): Response {
  return new Response(corpo, init);
}

function fluxoDe(pedacos: Uint8Array[], aoCancelar?: () => void): ReadableStream<Uint8Array> {
  let indice = 0;
  return new ReadableStream<Uint8Array>({
    pull(controle) {
      const pedaco = pedacos[indice];
      indice += 1;
      if (pedaco === undefined) {
        controle.close();
        return;
      }
      controle.enqueue(pedaco);
    },
    cancel() {
      aoCancelar?.();
    },
  });
}

describe("fontes", () => {
  it("define seis fontes com enderecos fixos no servidor esperado", () => {
    expect(FONTES).toHaveLength(QUANTIDADE_FONTES);
    expect(new Set(FONTES.map((fonte) => fonte.id)).size).toBe(QUANTIDADE_FONTES);
    for (const fonte of FONTES) {
      const url = new URL(fonte.url(new Date("2026-12-10T12:00:00-03:00")));
      expect(url.origin).toBe("https://service.vports.com.br");
      expect(url.username).toBe("");
      expect(url.password).toBe("");
    }
  });

  it("usa a data do dia e trinta dias na agenda", () => {
    const agenda = FONTES.find((fonte) => fonte.id === "bercos_agenda");
    const url = agenda?.url(new Date("2026-12-10T12:00:00-03:00")) ?? "";
    expect(url).toContain("data=2026-12-10");
    expect(url).toContain("dias=30");
  });
});

describe("download", () => {
  it("envia so User-Agent e Accept sem credenciais", async () => {
    const buscar = vi.fn<Buscar>(() => Promise.resolve(resposta("ok")));
    await baixar(URL_QUALQUER, rede(buscar));
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(url).toBe(URL_QUALQUER);
    expect(init?.redirect).toBe("manual");
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    expect(init?.credentials).toBeUndefined();
    expect(Object.keys(init?.headers ?? {}).sort()).toEqual(["Accept", "User-Agent"]);
    expect((init?.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
  });

  it("devolve os bytes recebidos", async () => {
    const bytes = await baixar(URL_QUALQUER, rede(() => Promise.resolve(resposta("conteudo"))));
    expect(new TextDecoder().decode(bytes)).toBe("conteudo");
  });

  it("recusa redirecionamentos e status diferente de 200", async () => {
    for (const status of [301, 302, 303, 307, 308, 204, 404, 500]) {
      const buscar = vi.fn<Buscar>(() =>
        Promise.resolve(resposta(status === 204 ? null : "x", { status, headers: { Location: "https://exemplo.com/" } })),
      );
      await expect(baixar(URL_QUALQUER, rede(buscar))).rejects.toBeInstanceOf(FonteIndisponivel);
      expect(buscar).toHaveBeenCalledTimes(TENTATIVAS);
      expect(buscar.mock.calls.every(([url]) => url === URL_QUALQUER)).toBe(true);
    }
  });

  it("tenta duas vezes com pausa e aceita a segunda", async () => {
    const buscar = vi
      .fn<Buscar>()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(resposta("segunda"));
    const deps = rede(buscar);
    const bytes = await baixar(URL_QUALQUER, deps);
    expect(new TextDecoder().decode(bytes)).toBe("segunda");
    expect(buscar).toHaveBeenCalledTimes(2);
    expect(deps.pausa).toHaveBeenCalledTimes(1);
  });

  it("desiste depois das tentativas", async () => {
    const buscar = vi.fn<Buscar>(() => Promise.reject(new Error("rede")));
    const deps = rede(buscar);
    await expect(baixar(URL_QUALQUER, deps)).rejects.toBeInstanceOf(FonteIndisponivel);
    expect(buscar).toHaveBeenCalledTimes(TENTATIVAS);
    expect(deps.pausa).toHaveBeenCalledTimes(TENTATIVAS - 1);
  });

  it("recusa corpo vazio", async () => {
    await expect(baixar(URL_QUALQUER, rede(() => Promise.resolve(resposta(""))))).rejects.toBeInstanceOf(
      FonteIndisponivel,
    );
    await expect(baixar(URL_QUALQUER, rede(() => Promise.resolve(resposta(null))))).rejects.toBeInstanceOf(
      FonteIndisponivel,
    );
  });

  it("recusa content-length declarado acima de oito megabytes", async () => {
    const buscar = vi.fn<Buscar>(() =>
      Promise.resolve(resposta("x", { headers: { "Content-Length": String(LIMITE_BYTES + 1) } })),
    );
    await expect(baixar(URL_QUALQUER, rede(buscar))).rejects.toBeInstanceOf(FonteIndisponivel);
  });

  it("cancela a leitura quando o fluxo passa de oito megabytes", async () => {
    const aoCancelar = vi.fn();
    const pedaco = new Uint8Array(1024 * 1024).fill(97);
    const buscar = vi.fn<Buscar>(() =>
      Promise.resolve(resposta(fluxoDe(Array.from({ length: 20 }, () => pedaco), aoCancelar))),
    );
    await expect(baixar(URL_QUALQUER, rede(buscar))).rejects.toBeInstanceOf(FonteIndisponivel);
    expect(aoCancelar).toHaveBeenCalled();
  });

  it("aceita corpo exatamente no limite", async () => {
    const pedaco = new Uint8Array(LIMITE_BYTES).fill(97);
    const bytes = await baixar(URL_QUALQUER, rede(() => Promise.resolve(resposta(fluxoDe([pedaco])))));
    expect(bytes.length).toBe(LIMITE_BYTES);
  });

  it("interrompe quando o tempo se esgota na conexao", async () => {
    const buscar: Buscar = () => new Promise<Response>(() => undefined);
    await expect(baixar(URL_QUALQUER, rede(buscar, 20))).rejects.toBeInstanceOf(FonteIndisponivel);
  });

  it("interrompe quando o fluxo trava no meio", async () => {
    const aoCancelar = vi.fn();
    const travado = new ReadableStream<Uint8Array>({
      start(controle) {
        controle.enqueue(new TextEncoder().encode("parcial"));
      },
      cancel() {
        aoCancelar();
      },
    });
    const buscar: Buscar = () => Promise.resolve(resposta(travado));
    await expect(baixar(URL_QUALQUER, rede(buscar, 30))).rejects.toBeInstanceOf(FonteIndisponivel);
    expect(aoCancelar).toHaveBeenCalled();
  });
});

describe("decodificacao", () => {
  it("decodifica utf-8 e iso-8859-1", () => {
    expect(decodificar(new TextEncoder().encode("Vitória"), "utf-8")).toBe("Vitória");
    expect(decodificar(Uint8Array.of(0x4d, 0x41, 0x43, 0x41, 0xc9), "iso-8859-1")).toBe("MACAÉ");
  });

  it("falha com bytes invalidos em utf-8", () => {
    expect(() => decodificar(Uint8Array.of(0xff, 0xfe, 0x41), "utf-8")).toThrow(LayoutMudou);
  });

  it("falha acima do limite de interpretacao", () => {
    expect(() => decodificar(new Uint8Array(LIMITE_PARSE_BYTES + 1).fill(97), "utf-8")).toThrow(LayoutMudou);
    expect(decodificar(new Uint8Array(LIMITE_PARSE_BYTES).fill(97), "utf-8")).toHaveLength(LIMITE_PARSE_BYTES);
  });
});

function navioPcn(sobrescritas: Partial<NavioPcn> = {}): NavioPcn {
  return {
    duv: "1",
    identificador: "1/2026",
    berco: null,
    navio: "X",
    bandeira: null,
    comprimentoM: null,
    caladoChegada: null,
    caladoSaida: null,
    agencia: null,
    cais: null,
    operador: null,
    data1: null,
    data2: null,
    terminal: "Outros",
    cargas: [],
    ...sobrescritas,
  };
}

function berco(sobrescritas: Partial<Berco> = {}): Berco {
  return {
    codigo: "1",
    nome: "1",
    porto: null,
    terminal: "Outros",
    status: "disponivel",
    navio: null,
    atracacao: null,
    carga_sentido: null,
    inicio: null,
    fim: null,
    motivo: null,
    observacao: null,
    x: null,
    y: null,
    ...sobrescritas,
  };
}

describe("validacao", () => {
  it("aceita paginas dentro dos limites", () => {
    const pagina = { atualizadaEm: null, navios: [navioPcn()] };
    expect(validarPaginaPcn(pagina)).toBe(pagina);
  });

  it("recusa navios demais e cargas demais", () => {
    const navios = Array.from({ length: MAXIMO_NAVIOS_PCN + 1 }, () => navioPcn());
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios })).toThrow(LayoutMudou);
    const carga = { operacao: "embarque", mercadoria: null, quantidade: 1, unidade: null, embalagem: null };
    const comCargas = navioPcn({ cargas: Array.from({ length: 51 }, () => carga) });
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [comCargas] })).toThrow(LayoutMudou);
  });

  it("recusa navio sem identificacao", () => {
    const sem = navioPcn({ duv: null, identificador: null });
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [sem] })).toThrow(LayoutMudou);
  });

  it("recusa numeros nao finitos e textos invalidos", () => {
    for (const comprimentoM of [Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [navioPcn({ comprimentoM })] })).toThrow(LayoutMudou);
    }
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [navioPcn({ navio: "a".repeat(301) })] })).toThrow(
      LayoutMudou,
    );
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [navioPcn({ navio: "a\u0000b" })] })).toThrow(
      LayoutMudou,
    );
    expect(() => validarPaginaPcn({ atualizadaEm: null, navios: [navioPcn({ navio: "a‮b" })] })).toThrow(
      LayoutMudou,
    );
  });

  it("limita linhas do lineup, bercos e eventos", () => {
    const linha: NavioLineup = {
      secao: "atracado",
      programacao: "1",
      berco: null,
      navio: "X",
      situacaoProgramacao: null,
      fundeio: null,
      atracacao: null,
      desatracacao: null,
      agencia: null,
      cargas: [],
    };
    expect(validarLineup([linha])).toHaveLength(1);
    expect(() => validarLineup(Array.from({ length: MAXIMO_LINHAS_LINEUP + 1 }, () => linha))).toThrow(LayoutMudou);
    expect(validarBercos([berco()])).toHaveLength(1);
    expect(() => validarBercos(Array.from({ length: MAXIMO_BERCOS + 1 }, () => berco()))).toThrow(LayoutMudou);
    expect(() => validarBercos([berco({ x: Number.POSITIVE_INFINITY })])).toThrow(LayoutMudou);
    const evento: EventoAgenda = { berco: "1", inicio: "2026-12-10T10:00:00-03:00", fim: null, tipo: "atracacao", descricao: null };
    expect(validarAgenda([evento])).toHaveLength(1);
    expect(() => validarAgenda(Array.from({ length: MAXIMO_EVENTOS_AGENDA + 1 }, () => evento))).toThrow(LayoutMudou);
  });

  it("mede o limite do corpo em bytes", () => {
    expect(cabeNoLimite("a".repeat(MAXIMO_AGORA_BYTES))).toBe(true);
    expect(cabeNoLimite("a".repeat(MAXIMO_AGORA_BYTES + 1))).toBe(false);
    expect(cabeNoLimite("é".repeat(MAXIMO_AGORA_BYTES / 2))).toBe(true);
    expect(cabeNoLimite("é".repeat(MAXIMO_AGORA_BYTES / 2 + 1))).toBe(false);
  });
});
