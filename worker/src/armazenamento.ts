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
import { montarCorpo } from "./coleta/consolidacao.ts";
import { LIMITE_CORPO_CARACTERES, RELEITURA_DETALHE_MS, RETENCAO_ENCERRADAS_MS } from "./coleta/estado.ts";
import type { InicioDoCiclo, LinhaViagem, ViagemParaDetalhe } from "./coleta/estado.ts";
import { prepararEsquema } from "./coleta/migracao.ts";
import type { CartaoPainel, StatusFonte, TipoOperacao } from "./coleta/tipos.ts";
import { formatarData } from "./http.ts";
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

const COLUNAS_DA_VIAGEM =
  "viagem, nome_sce, navio, tipo, operador, berco, terminal, inicio, ultima_requisicao, etiqueta, carga_porao, prev_un, prev_kg, real_un, real_kg, saldo_un, saldo_kg, estado, detalhe_lido_em, poroes, producao";

export class Armazenamento extends DurableObject<Ambiente> {
  constructor(ctx: DurableObjectState, env: Ambiente) {
    super(ctx, env);
    prepararEsquema(ctx.storage.sql);
  }

  iniciarCiclo(agora: number): InicioDoCiclo {
    const linha = this.ctx.storage.sql
      .exec<{
        cookie: string | null;
        login_bloqueado_ate: number;
        hash_painel: string | null;
        resultado_painel: string | null;
      }>("SELECT cookie, login_bloqueado_ate, hash_painel, resultado_painel FROM sce_estado WHERE id = 1")
      .one();
    this.ctx.storage.sql.exec("UPDATE sce_estado SET verificado_em = ? WHERE id = 1", agora);
    return {
      cookie: linha.cookie,
      loginBloqueadoAte: linha.login_bloqueado_ate,
      hashPainel: linha.hash_painel,
      resultadoPainel: linha.resultado_painel,
    };
  }

  salvarSessao(cookie: string | null): void {
    this.ctx.storage.sql.exec("UPDATE sce_estado SET cookie = ? WHERE id = 1", cookie);
  }

  bloquearLogin(ate: number): void {
    this.ctx.storage.sql.exec("UPDATE sce_estado SET login_bloqueado_ate = ? WHERE id = 1", ate);
  }

  aplicarPainel(cartoes: CartaoPainel[], hash: string): void {
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const presentes = new Set(cartoes.map((cartao) => cartao.viagem));
      const abertas = sql
        .exec<{ viagem: string }>("SELECT viagem FROM sce_viagens WHERE estado = 'aberta'")
        .toArray();
      for (const aberta of abertas) {
        if (!presentes.has(aberta.viagem)) {
          sql.exec("UPDATE sce_viagens SET estado = 'saiu' WHERE viagem = ?", aberta.viagem);
        }
      }
      for (const cartao of cartoes) {
        sql.exec(
          "INSERT INTO sce_viagens (viagem, nome_sce, navio, tipo, operador, berco, terminal, inicio, ultima_requisicao, etiqueta, prev_un, prev_kg, real_un, real_kg, saldo_un, saldo_kg, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aberta') ON CONFLICT (viagem) DO UPDATE SET nome_sce = excluded.nome_sce, navio = excluded.navio, tipo = excluded.tipo, operador = excluded.operador, berco = excluded.berco, terminal = excluded.terminal, inicio = excluded.inicio, ultima_requisicao = excluded.ultima_requisicao, etiqueta = excluded.etiqueta, prev_un = excluded.prev_un, prev_kg = excluded.prev_kg, real_un = excluded.real_un, real_kg = excluded.real_kg, saldo_un = excluded.saldo_un, saldo_kg = excluded.saldo_kg, estado = 'aberta', encerrada_em = NULL",
          cartao.viagem,
          cartao.nomeSce,
          cartao.navio,
          cartao.tipo,
          cartao.operador,
          cartao.berco,
          cartao.terminal,
          cartao.inicio,
          cartao.ultimaRequisicao,
          cartao.etiqueta,
          cartao.previsto.unidades,
          cartao.previsto.kg,
          cartao.realizado.unidades,
          cartao.realizado.kg,
          cartao.saldo.unidades,
          cartao.saldo.kg,
        );
      }
      sql.exec(
        "UPDATE sce_estado SET hash_painel = ?, resultado_painel = 'ok', sujo = 1 WHERE id = 1",
        hash,
      );
    });
  }

  marcarPainel(resultado: "layout_mudou", hash: string): void {
    this.ctx.storage.sql.exec(
      "UPDATE sce_estado SET hash_painel = ?, resultado_painel = ? WHERE id = 1",
      hash,
      resultado,
    );
  }

  viagensSaidas(): string[] {
    return this.ctx.storage.sql
      .exec<{ viagem: string }>("SELECT viagem FROM sce_viagens WHERE estado = 'saiu' ORDER BY viagem")
      .toArray()
      .map((linha) => linha.viagem);
  }

  aplicarEncerradas(agora: number, cartoes: CartaoPainel[]): void {
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const lidas = new Map(cartoes.map((cartao) => [cartao.viagem, cartao]));
      const pendentes = sql
        .exec<{ viagem: string }>("SELECT viagem FROM sce_viagens WHERE estado = 'saiu'")
        .toArray();
      for (const pendente of pendentes) {
        const cartao = lidas.get(pendente.viagem);
        if (cartao === undefined) {
          sql.exec("UPDATE sce_viagens SET estado = 'encerrada', encerrada_em = ? WHERE viagem = ?", agora, pendente.viagem);
          continue;
        }
        sql.exec(
          "UPDATE sce_viagens SET operador = ?, berco = ?, terminal = ?, inicio = ?, ultima_requisicao = ?, etiqueta = ?, prev_un = ?, prev_kg = ?, real_un = ?, real_kg = ?, saldo_un = ?, saldo_kg = ?, estado = 'encerrada', encerrada_em = ? WHERE viagem = ?",
          cartao.operador,
          cartao.berco,
          cartao.terminal,
          cartao.inicio,
          cartao.ultimaRequisicao,
          cartao.etiqueta,
          cartao.previsto.unidades,
          cartao.previsto.kg,
          cartao.realizado.unidades,
          cartao.realizado.kg,
          cartao.saldo.unidades,
          cartao.saldo.kg,
          agora,
          pendente.viagem,
        );
      }
      sql.exec("UPDATE sce_estado SET sujo = 1 WHERE id = 1");
    });
  }

  proximoDetalhe(agora: number, aceitaVolume: boolean): ViagemParaDetalhe | null {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const linhas = sql
        .exec<{ viagem: string; tipo: TipoOperacao; prioridade: number }>(
          `SELECT viagem, tipo, CASE
             WHEN detalhe_lido_em IS NULL THEN 0
             WHEN IFNULL(real_un, -1) != IFNULL(det_real_un, -1) OR IFNULL(real_kg, -1) != IFNULL(det_real_kg, -1) OR IFNULL(ultima_requisicao, '') != IFNULL(det_ult_req, '') THEN 1
             WHEN detalhe_lido_em < ? THEN 2
             ELSE 3 END AS prioridade
           FROM sce_viagens
           WHERE estado = 'aberta' AND (? = 1 OR tipo != 'volume')
           ORDER BY prioridade ASC, tentado_em ASC, viagem ASC
           LIMIT 1`,
          agora - RELEITURA_DETALHE_MS,
          aceitaVolume ? 1 : 0,
        )
        .toArray();
      const escolhida = linhas[0];
      if (escolhida === undefined) {
        return null;
      }
      if (escolhida.prioridade === 3) {
        return null;
      }
      sql.exec("UPDATE sce_viagens SET tentado_em = ? WHERE viagem = ?", agora, escolhida.viagem);
      return { viagem: escolhida.viagem, tipo: escolhida.tipo };
    });
  }

  gravarDetalhe(agora: number, viagem: string, poroes: string, producao: string, carga: string | null): void {
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      sql.exec(
        "UPDATE sce_viagens SET poroes = ?, producao = ?, carga_porao = ?, detalhe_lido_em = ?, det_real_un = real_un, det_real_kg = real_kg, det_ult_req = ultima_requisicao WHERE viagem = ?",
        poroes,
        producao,
        carga,
        agora,
        viagem,
      );
      sql.exec("UPDATE sce_estado SET sujo = 1 WHERE id = 1");
    });
  }

  fecharCiclo(agora: number, fonte: StatusFonte, painelOk: boolean): boolean {
    try {
      return this.ctx.storage.transactionSync(() => this.concluirCiclo(agora, fonte, painelOk));
    } catch (erro) {
      if (!(erro instanceof RangeError)) {
        throw erro;
      }
      this.ctx.storage.sql.exec(
        "UPDATE sce_estado SET verificado_em = ?, fonte = 'layout_mudou' WHERE id = 1",
        agora,
      );
      return false;
    }
  }

  private concluirCiclo(agora: number, fonte: StatusFonte, painelOk: boolean): boolean {
    const sql = this.ctx.storage.sql;
    const limite = agora - RETENCAO_ENCERRADAS_MS;
    const vencidas = sql
      .exec<{ total: number }>(
        "SELECT COUNT(*) AS total FROM sce_viagens WHERE estado = 'encerrada' AND encerrada_em < ?",
        limite,
      )
      .one().total;
    sql.exec("DELETE FROM sce_viagens WHERE estado = 'encerrada' AND encerrada_em < ?", limite);
    const estado = sql.exec<{ sujo: number; corpo: string | null }>("SELECT sujo, corpo FROM sce_estado WHERE id = 1").one();
    let corpo = estado.corpo;
    if (estado.sujo === 1 || vencidas > 0 || corpo === null) {
      const linhas = sql
        .exec<LinhaViagem>(`SELECT ${COLUNAS_DA_VIAGEM} FROM sce_viagens`)
        .toArray();
      corpo = montarCorpo(linhas, formatarData);
      if (corpo.length > LIMITE_CORPO_CARACTERES) {
        throw new RangeError("corpo");
      }
    }
    sql.exec(
      "UPDATE sce_estado SET corpo = ?, sujo = 0, verificado_em = ?, fonte = ?, lido_em = CASE WHEN ? = 1 THEN ? ELSE lido_em END WHERE id = 1",
      corpo,
      agora,
      fonte,
      painelOk ? 1 : 0,
      agora,
    );
    return true;
  }

  agoraAtual(): string | null {
    const linha = this.ctx.storage.sql
      .exec<{ corpo: string | null; lido_em: number | null; verificado_em: number | null; fonte: string | null }>(
        "SELECT corpo, lido_em, verificado_em, fonte FROM sce_estado WHERE id = 1",
      )
      .one();
    if (linha.corpo === null || linha.lido_em === null) {
      return null;
    }
    return comporAgora(linha.corpo, linha.lido_em, linha.verificado_em ?? linha.lido_em, linha.fonte ?? "ok");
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
