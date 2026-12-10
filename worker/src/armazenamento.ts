import { DurableObject } from "cloudflare:workers";
import type { Ambiente, LinhaAcesso, MetaAcesso, Reserva, ResultadoAcesso } from "./ambiente.ts";
import {
  BLOQUEIO_SEGUNDOS,
  LIMITE_LINHAS_LOG,
  MAXIMO_FALHAS,
  MAXIMO_NAVEGADOR,
  MAXIMO_USUARIO,
  RETENCAO_LOG_DIAS,
} from "./constantes.ts";
import { comporAgora } from "./coleta/composicao.ts";
import { QUANTIDADE_FONTES } from "./coleta/estado.ts";
import type { EntradaColeta, EstadoColeta, FonteGuardada, InicioDaColeta, LinhaFonte } from "./coleta/estado.ts";
import { escolherFonte } from "./coleta/rodizio.ts";
import { removerControles, truncar } from "./normalizar.ts";

const DIA_MS = 86400000;
const MAXIMO_IP = 45;

type Tentativa = { falhas: number; expira_em: number };
type LinhaBanco = {
  em: number;
  usuario: string;
  resultado: string;
  ip: string | null;
  navegador: string | null;
};

function limpar(texto: string | null, maximo: number): string | null {
  if (texto === null) {
    return null;
  }
  const limpo = truncar(removerControles(texto), maximo);
  return limpo === "" ? null : limpo;
}

export class Armazenamento extends DurableObject<Ambiente> {
  constructor(ctx: DurableObjectState, env: Ambiente) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS tentativas (nome TEXT PRIMARY KEY, falhas INTEGER NOT NULL, expira_em INTEGER NOT NULL)",
    );
    sql.exec("CREATE INDEX IF NOT EXISTS tentativas_expira ON tentativas (expira_em)");
    sql.exec(
      "CREATE TABLE IF NOT EXISTS revogadas (id TEXT PRIMARY KEY, expira_em INTEGER NOT NULL)",
    );
    sql.exec("CREATE INDEX IF NOT EXISTS revogadas_expira ON revogadas (expira_em)");
    sql.exec(
      "CREATE TABLE IF NOT EXISTS acessos (id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, usuario TEXT NOT NULL, resultado TEXT NOT NULL, ip TEXT, navegador TEXT)",
    );
    sql.exec("CREATE INDEX IF NOT EXISTS acessos_em ON acessos (em)");
    sql.exec(
      "CREATE TABLE IF NOT EXISTS coleta_fontes (id TEXT PRIMARY KEY, hash TEXT, resultado TEXT, status TEXT NOT NULL, dados TEXT)",
    );
    sql.exec(
      "CREATE TABLE IF NOT EXISTS coleta_estado (id INTEGER PRIMARY KEY CHECK (id = 1), ponteiro INTEGER NOT NULL, corpo TEXT, coletado_em TEXT, verificado_em TEXT)",
    );
    sql.exec("INSERT OR IGNORE INTO coleta_estado (id, ponteiro) VALUES (1, 0)");
    const colunas = sql
      .exec<{ name: string }>("SELECT name FROM pragma_table_info('coleta_estado')")
      .toArray();
    if (!colunas.some((coluna) => coluna.name === "extra_usado")) {
      sql.exec("ALTER TABLE coleta_estado ADD COLUMN extra_usado INTEGER NOT NULL DEFAULT 0");
    }
  }

  iniciarColeta(ids: string[]): InicioDaColeta {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const estado = sql
        .exec<{ ponteiro: number; extra_usado: number }>(
          "SELECT ponteiro, extra_usado FROM coleta_estado WHERE id = 1",
        )
        .one();
      const linhas = sql
        .exec<{ id: string; hash: string | null; resultado: string | null; status: string; tem_dados: number }>(
          "SELECT id, hash, resultado, status, dados IS NOT NULL AS tem_dados FROM coleta_fontes",
        )
        .toArray();
      const comDados = new Set(linhas.filter((linha) => linha.tem_dados === 1).map((linha) => linha.id));
      const semDados = new Set(ids.filter((id) => !comDados.has(id)));
      const escolha = escolherFonte(ids, estado.ponteiro, estado.extra_usado === 1, semDados);
      if (escolha.extra) {
        sql.exec("UPDATE coleta_estado SET extra_usado = 1 WHERE id = 1");
      } else {
        this.avancarPonteiro();
      }
      const fonteId = ids[escolha.indice] ?? "";
      const linha = linhas.find((item) => item.id === fonteId);
      return {
        fonteId,
        anterior:
          linha === undefined ? null : { hash: linha.hash, resultado: linha.resultado, status: linha.status },
      };
    });
  }

  fontesGuardadas(): FonteGuardada[] {
    return this.ctx.storage.sql
      .exec<FonteGuardada>("SELECT id, status, dados FROM coleta_fontes")
      .toArray();
  }

  private avancarPonteiro(): void {
    const sql = this.ctx.storage.sql;
    sql.exec(
      "UPDATE coleta_estado SET ponteiro = (ponteiro + 1) % ?, extra_usado = CASE WHEN (ponteiro + 1) % ? = 0 THEN 0 ELSE extra_usado END WHERE id = 1",
      QUANTIDADE_FONTES,
      QUANTIDADE_FONTES,
    );
  }

  estadoColeta(): EstadoColeta {
    const sql = this.ctx.storage.sql;
    const estado = sql
      .exec<{ ponteiro: number }>("SELECT ponteiro FROM coleta_estado WHERE id = 1")
      .one();
    const fontes = sql
      .exec<LinhaFonte>("SELECT id, hash, resultado, status, dados FROM coleta_fontes")
      .toArray();
    return { ponteiro: estado.ponteiro, fontes };
  }

  gravarColeta(entrada: EntradaColeta): void {
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      sql.exec(
        "INSERT INTO coleta_fontes (id, hash, resultado, status, dados) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET hash = COALESCE(excluded.hash, coleta_fontes.hash), resultado = COALESCE(excluded.resultado, coleta_fontes.resultado), status = excluded.status, dados = COALESCE(excluded.dados, coleta_fontes.dados)",
        entrada.fonteId,
        entrada.hash,
        entrada.resultado,
        entrada.status,
        entrada.dados,
      );
      const atual = sql
        .exec<{ corpo: string | null }>("SELECT corpo FROM coleta_estado WHERE id = 1")
        .one();
      if (entrada.corpo !== null && entrada.corpo !== atual.corpo) {
        sql.exec(
          "UPDATE coleta_estado SET corpo = ?, coletado_em = ? WHERE id = 1",
          entrada.corpo,
          entrada.agoraIso,
        );
      }
      if (entrada.leuFonte) {
        sql.exec("UPDATE coleta_estado SET verificado_em = ? WHERE id = 1", entrada.agoraIso);
      }
      if (entrada.avancar !== false) {
        this.avancarPonteiro();
      }
    });
  }

  agoraAtual(): string | null {
    const linha = this.ctx.storage.sql
      .exec<{ corpo: string | null; coletado_em: string | null; verificado_em: string | null }>(
        "SELECT corpo, coletado_em, verificado_em FROM coleta_estado WHERE id = 1",
      )
      .one();
    if (linha.corpo === null || linha.coletado_em === null) {
      return null;
    }
    return comporAgora(linha.corpo, linha.coletado_em, linha.verificado_em ?? linha.coletado_em);
  }

  private limparVencidos(agora: number): void {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM tentativas WHERE expira_em <= ?", agora);
    sql.exec("DELETE FROM revogadas WHERE expira_em <= ?", agora);
    sql.exec("DELETE FROM acessos WHERE em < ?", agora - RETENCAO_LOG_DIAS * DIA_MS);
  }

  private registrar(
    agora: number,
    usuario: string,
    resultado: ResultadoAcesso,
    meta: MetaAcesso,
  ): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO acessos (em, usuario, resultado, ip, navegador) VALUES (?, ?, ?, ?, ?)",
      agora,
      truncar(removerControles(usuario), MAXIMO_USUARIO),
      resultado,
      limpar(meta.ip, MAXIMO_IP),
      limpar(meta.navegador, MAXIMO_NAVEGADOR),
    );
  }

  reservar(nome: string, usuarioDigitado: string, meta: MetaAcesso): Reserva {
    return this.ctx.storage.transactionSync(() => {
      const agora = Date.now();
      this.limparVencidos(agora);
      const sql = this.ctx.storage.sql;
      const atual = sql
        .exec<Tentativa>("SELECT falhas, expira_em FROM tentativas WHERE nome = ?", nome)
        .toArray()[0];
      if (atual !== undefined && atual.falhas >= MAXIMO_FALHAS) {
        this.registrar(agora, usuarioDigitado, "bloqueado", meta);
        return {
          bloqueado: true,
          retryAfter: Math.max(1, Math.ceil((atual.expira_em - agora) / 1000)),
        };
      }
      sql.exec(
        "INSERT INTO tentativas (nome, falhas, expira_em) VALUES (?, ?, ?) ON CONFLICT (nome) DO UPDATE SET falhas = excluded.falhas, expira_em = excluded.expira_em",
        nome,
        (atual?.falhas ?? 0) + 1,
        agora + BLOQUEIO_SEGUNDOS * 1000,
      );
      return { bloqueado: false };
    });
  }

  concluir(nome: string, acertou: boolean, usuarioDigitado: string, meta: MetaAcesso): void {
    this.ctx.storage.transactionSync(() => {
      const agora = Date.now();
      if (acertou) {
        this.ctx.storage.sql.exec("DELETE FROM tentativas WHERE nome = ?", nome);
      }
      this.registrar(agora, usuarioDigitado, acertou ? "entrou" : "falhou", meta);
    });
  }

  sair(id: string, expiraEmSegundos: number, usuario: string, meta: MetaAcesso): void {
    this.ctx.storage.transactionSync(() => {
      const agora = Date.now();
      this.limparVencidos(agora);
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO revogadas (id, expira_em) VALUES (?, ?)",
        id,
        expiraEmSegundos * 1000,
      );
      this.registrar(agora, usuario, "saiu", meta);
    });
  }

  revogada(id: string): boolean {
    const agora = Date.now();
    this.limparVencidos(agora);
    return (
      this.ctx.storage.sql
        .exec<{ achou: number }>("SELECT 1 AS achou FROM revogadas WHERE id = ?", id)
        .toArray().length > 0
    );
  }

  listar(dias: number): LinhaAcesso[] {
    const agora = Date.now();
    this.limparVencidos(agora);
    return this.ctx.storage.sql
      .exec<LinhaBanco>(
        "SELECT em, usuario, resultado, ip, navegador FROM acessos WHERE em >= ? ORDER BY em DESC, id DESC LIMIT ?",
        agora - dias * DIA_MS,
        LIMITE_LINHAS_LOG,
      )
      .toArray()
      .map((linha) => ({ ...linha, resultado: linha.resultado as ResultadoAcesso }));
  }
}
