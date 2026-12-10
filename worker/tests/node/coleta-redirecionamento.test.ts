import { describe, expect, it, vi } from "vitest";
import { BASE, baixar } from "../../src/coleta/fontes.ts";
import type { Buscar, DependenciasDeRede } from "../../src/coleta/fontes.ts";
import { FalhaFonte } from "../../src/coleta/tipos.ts";

const ORIGEM = "https://service.vports.com.br";
const INICIAL = `${BASE}/sgp/PainelOperacionalBercos_Site/?action=getDados`;

function rede(buscar: Buscar, timeoutMs = 1000): DependenciasDeRede {
  return { buscar, pausa: vi.fn(() => Promise.resolve()), timeoutMs };
}

function desvio(destino: string | null, status = 302, cabecalhos: Record<string, string> = {}): Response {
  const headers = new Headers(cabecalhos);
  if (destino !== null) {
    headers.set("Location", destino);
  }
  return new Response(null, { status, headers });
}

function sequencia(...respostas: Response[]): ReturnType<typeof vi.fn<Buscar>> {
  const fila = [...respostas];
  return vi.fn<Buscar>(() => {
    const proxima = fila.shift();
    return proxima === undefined ? Promise.reject(new Error("sem resposta")) : Promise.resolve(proxima);
  });
}

async function falha(buscar: Buscar): Promise<FalhaFonte> {
  const erro: unknown = await baixar(INICIAL, rede(buscar)).catch((causa: unknown) => causa);
  expect(erro).toBeInstanceOf(FalhaFonte);
  return erro as FalhaFonte;
}

describe("redirecionamentos da Vports", () => {
  it("segue um redirecionamento para o mesmo host dentro de /online/", async () => {
    const buscar = sequencia(desvio("/online/sgp/novo/?action=getDados"), new Response("final"));
    const bytes = await baixar(INICIAL, rede(buscar));
    expect(new TextDecoder().decode(bytes)).toBe("final");
    expect(buscar.mock.calls.map(([url]) => url)).toEqual([INICIAL, `${ORIGEM}/online/sgp/novo/?action=getDados`]);
  });

  it("aceita todos os status de redirecionamento e mantem GET sem corpo", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      const buscar = sequencia(desvio(`${ORIGEM}/online/x`, status), new Response("ok"));
      await baixar(INICIAL, rede(buscar));
      for (const [, init] of buscar.mock.calls) {
        expect(init.method).toBe("GET");
        expect(init.body).toBeUndefined();
        expect(init.redirect).toBe("manual");
      }
    }
  });

  it("segue ate tres saltos e recusa o quarto", async () => {
    const tres = sequencia(desvio("/online/a"), desvio("/online/b"), desvio("/online/c"), new Response("ok"));
    await expect(baixar(INICIAL, rede(tres))).resolves.toBeInstanceOf(Uint8Array);
    let contador = 0;
    const quatro = vi.fn<Buscar>(() => {
      contador += 1;
      return Promise.resolve(desvio(`/online/salto${String(contador)}`));
    });
    const erro = await falha(quatro);
    expect(erro.motivo).toBe("redirecionamento_recusado");
    expect(quatro).toHaveBeenCalledTimes(8);
  });

  it("recusa destinos fora da regra sem fazer nova requisicao", async () => {
    const recusados = [
      "https://service.vports.com.br.evil.test/online/x",
      "https://evil.test/online/x",
      "//evil.test/x",
      "http://service.vports.com.br/online/x",
      "https://service.vports.com.br:8443/online/x",
      "https://a:b@service.vports.com.br/online/x",
      "https://usuario@service.vports.com.br/online/x",
      "https://service.vports.com.br/admin",
      "/online/../../x",
      "/online/%2e%2e/x",
      "/onlinex/a",
      "javascript:alert(1)",
      "https://service.vports.com.br/",
    ];
    for (const destino of recusados) {
      const buscar = vi.fn<Buscar>(() => Promise.resolve(desvio(destino)));
      const erro = await falha(buscar);
      expect(erro.motivo, destino).toBe("redirecionamento_recusado");
      expect(buscar, destino).toHaveBeenCalledTimes(2);
      expect(buscar.mock.calls.every(([url]) => url === INICIAL)).toBe(true);
    }
  });

  it("recusa redirecionamento sem Location ou com Location vazio", async () => {
    for (const destino of [null, ""]) {
      const erro = await falha(vi.fn<Buscar>(() => Promise.resolve(desvio(destino))));
      expect(erro.motivo).toBe("redirecionamento_recusado");
      expect(erro.status).toBe(302);
    }
  });

  it("recusa status 3xx que nao seguem a regra", async () => {
    for (const status of [300, 304, 305]) {
      const erro = await falha(vi.fn<Buscar>(() => Promise.resolve(desvio("/online/x", status))));
      expect(erro.motivo).toBe("http_status");
      expect(erro.status).toBe(status);
    }
  });

  it("recusa laco entre duas paginas e para na repeticao", async () => {
    const a = `${ORIGEM}/online/a`;
    const b = `${ORIGEM}/online/b`;
    const buscar = vi.fn<Buscar>((url) => Promise.resolve(desvio(url === a ? b : a)));
    const chamada = baixar(a, rede(buscar));
    const erro: unknown = await chamada.catch((causa: unknown) => causa);
    expect((erro as FalhaFonte).motivo).toBe("laco_redirecionamento");
    expect(buscar.mock.calls.map(([url]) => url)).toEqual([a, b, a, b]);
  });

  it("recusa redirecionamento para a propria pagina", async () => {
    const buscar = vi.fn<Buscar>((url) => Promise.resolve(desvio(url)));
    const erro = await falha(buscar);
    expect(erro.motivo).toBe("laco_redirecionamento");
  });

  it("cancela o corpo de cada redirecionamento sem le-lo", async () => {
    const aoCancelar = vi.fn();
    const corpo = new ReadableStream<Uint8Array>({
      start(controle) {
        controle.enqueue(new TextEncoder().encode("pagina de redirecionamento"));
      },
      cancel() {
        aoCancelar();
      },
    });
    const buscar = sequencia(
      new Response(corpo, { status: 302, headers: { Location: "/online/x" } }),
      new Response("ok"),
    );
    await baixar(INICIAL, rede(buscar));
    expect(aoCancelar).toHaveBeenCalledTimes(1);
  });

  it("limita o tempo da cadeia inteira com um unico sinal", async () => {
    const sinais = new Set<AbortSignal | null | undefined>();
    const buscar = vi.fn<Buscar>((url, init) => {
      sinais.add(init.signal);
      return new Promise<Response>((resolver) => {
        setTimeout(() => {
          resolver(desvio(`${url}x`));
        }, 40);
      });
    });
    const inicio = Date.now();
    const erro = await baixar(`${ORIGEM}/online/l`, rede(buscar, 100)).catch((causa: unknown) => causa);
    expect(erro).toBeInstanceOf(FalhaFonte);
    expect((erro as FalhaFonte).motivo).toBe("tempo_esgotado");
    expect(Date.now() - inicio).toBeLessThan(1000);
    expect(sinais.size).toBe(2);
  });

  it("aplica o limite de oito megabytes depois de um redirecionamento", async () => {
    const pedaco = new Uint8Array(1024 * 1024).fill(97);
    const buscar = vi.fn<Buscar>((url) => {
      if (url === INICIAL) {
        return Promise.resolve(desvio("/online/x"));
      }
      return Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controle) {
              controle.enqueue(pedaco);
            },
          }),
        ),
      );
    });
    const erro = await falha(buscar);
    expect(erro.motivo).toBe("grande_demais");
  });

  it("nao envia cookie quando o redirecionamento nao pede", async () => {
    const buscar = sequencia(desvio("/online/x"), new Response("ok"));
    await baixar(INICIAL, rede(buscar));
    for (const [, init] of buscar.mock.calls) {
      expect(Object.keys(init.headers as Record<string, string>).sort()).toEqual(["Accept", "User-Agent"]);
    }
  });

  it("reenvia so em memoria o cookie recebido no redirecionamento, sempre para o host fixo", async () => {
    const buscar = sequencia(
      desvio("/online/x", 302, { "Set-Cookie": "PHPSESSID=abc123; path=/; secure; HttpOnly" }),
      new Response("ok"),
    );
    await baixar(INICIAL, rede(buscar));
    const [primeira, segunda] = buscar.mock.calls;
    expect((primeira?.[1].headers as Record<string, string>)["Cookie"]).toBeUndefined();
    expect((segunda?.[1].headers as Record<string, string>)["Cookie"]).toBe("PHPSESSID=abc123");
    expect(new URL(segunda?.[0] ?? "").hostname).toBe("service.vports.com.br");
  });

  it("descarta cookies malformados e nao os guarda entre tentativas", async () => {
    const primeira = sequencia(
      desvio("/online/x", 302, { "Set-Cookie": "a=b c" }),
      new Response("", { status: 500 }),
    );
    await expect(baixar(INICIAL, rede(primeira))).rejects.toBeInstanceOf(FalhaFonte);
    for (const [, init] of primeira.mock.calls) {
      expect((init.headers as Record<string, string>)["Cookie"]).toBeUndefined();
    }
    const segunda = sequencia(
      desvio("/online/x", 302, { "Set-Cookie": "sessao=1" }),
      new Response("", { status: 500 }),
      new Response("ok"),
    );
    await baixar(INICIAL, rede(segunda));
    expect((segunda.mock.calls[2]?.[1].headers as Record<string, string>)["Cookie"]).toBeUndefined();
  });

  it("classifica a falha pelo motivo", async () => {
    expect((await falha(vi.fn<Buscar>(() => Promise.resolve(new Response("", { status: 503 }))))).motivo).toBe("http_status");
    expect((await falha(vi.fn<Buscar>(() => Promise.resolve(new Response(""))))).motivo).toBe("vazio");
    expect((await falha(vi.fn<Buscar>(() => Promise.reject(new TypeError("rede"))))).motivo).toBe("rede");
    const erro = await falha(vi.fn<Buscar>(() => Promise.reject(new TypeError("trecho <html> da pagina"))));
    expect(erro.erro).toBe("TypeError");
    expect(JSON.stringify(erro)).not.toContain("html");
    const grande = new Response("x", { headers: { "Content-Length": String(9 * 1024 * 1024) } });
    expect((await falha(vi.fn<Buscar>(() => Promise.resolve(grande)))).motivo).toBe("grande_demais");
  });

  it("registra o local do destino recusado sem query nem fragmento", async () => {
    const erro = await falha(
      vi.fn<Buscar>(() => Promise.resolve(desvio("https://evil.test/caminho/x?token=segredo#frag"))),
    );
    expect(erro.local).toBe("evil.test/caminho/x");
  });
});
