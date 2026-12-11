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
import {
  DURACAO_TRAVA_MS,
  INTERVALO_COLETA_S,
  JANELA_SAUDE_MS,
  LIMITE_CORPO_CARACTERES,
  MAXIMO_EXECUCOES_NA_SAUDE,
  RELEITURA_DETALHE_MS,
  RETENCAO_ENCERRADAS_MS,
  RETENCAO_EXECUCOES_MS,
} from "./coleta/estado.ts";
import type {
  CicloIgnorado,
  InicioDoCiclo,
  LinhaDeExecucao,
  LinhaViagem,
  ResultadoDoFechamento,
  ViagemParaDetalhe,
} from "./coleta/estado.ts";
import { prepararEsquema } from "./coleta/migracao.ts";
import type { CartaoPainel, MotivoFalha, ResultadoExecucao, StatusFonte, TipoOperacao } from "./coleta/tipos.ts";
import { formatarData } from "./http.ts";
import type { FilaGuardada } from "./fila.ts";
import { removerControles, truncar } from "./normalizar.ts";
import {
  MAXIMO_CONTADOR,
  MAXIMO_MS,
  etapaConhecida,
  idDeExecucaoValido,
  inteiroLimitado,
  motivoConhecido,
  resultadoConhecido,
  statusHttpValido,
  viagensValidas,
} from "./registro.ts";

const DIA_MS = 86400000;
const MAXIMO_IP = 45;

export interface RemessaParaGuardar {
  geradoTexto: string;
  geradoEm: number;
  fontes: string;
  navios: string;
}

type Tentativa = { falhas: number; expira_em: number };
type LinhaBanco = {
  em: number;
  usuario: string;
  resultado: string;
  ip: string | null;
  navegador: string | null;
};

export interface SaudeDaColeta {
  agora: string;
  intervalo_coleta_s: number;
  ultima_execucao: string | null;
  ultima_leitura_boa: string | null;
  falhas_seguidas: number;
  login_bloqueado_ate: string | null;
  sessao_sce: boolean;
  fila_recebida_em: string | null;
  contagem_24h: Record<ResultadoExecucao, number>;
  motivos_24h: Record<string, number>;
  execucoes: {
    id: string;
    inicio: string;
    ms: number;
    resultado: string;
    motivo: string | null;
    etapa: string | null;
    status_http: number | null;
    requisicoes: number;
    login: boolean;
    painel_mudou: boolean;
    cartoes: number | null;
    viagens_detalhe: string[];
    mudancas: number;
  }[];
}

function lerViagens(texto: string): string[] {
  try {
    const valor: unknown = JSON.parse(texto);
    return Array.isArray(valor) ? viagensValidas(valor) : [];
  } catch {
    return [];
  }
}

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

  private dono(dono: string): boolean {
    const linha = this.ctx.storage.sql
      .exec<{ coleta_dono: string | null }>("SELECT coleta_dono FROM coleta_controle WHERE id = 1")
      .one();
    return linha.coleta_dono !== null && linha.coleta_dono === dono;
  }

  iniciarCiclo(agora: number, dono: string): InicioDoCiclo | CicloIgnorado {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const controle = sql
        .exec<{
          coleta_em_andamento_ate: number;
          login_enviado_em: number;
          falhas_seguidas: number;
          cartoes: number | null;
        }>("SELECT coleta_em_andamento_ate, login_enviado_em, falhas_seguidas, cartoes FROM coleta_controle WHERE id = 1")
        .one();
      if (controle.coleta_em_andamento_ate > agora) {
        return { ignorada: true } as const;
      }
      sql.exec(
        "UPDATE coleta_controle SET coleta_em_andamento_ate = ?, coleta_dono = ? WHERE id = 1",
        agora + DURACAO_TRAVA_MS,
        dono,
      );
      const linha = sql
        .exec<{
          cookie: string | null;
          login_bloqueado_ate: number;
          hash_painel: string | null;
          resultado_painel: string | null;
        }>("SELECT cookie, login_bloqueado_ate, hash_painel, resultado_painel FROM sce_estado WHERE id = 1")
        .one();
      sql.exec("UPDATE sce_estado SET verificado_em = ? WHERE id = 1", agora);
      return {
        ignorada: false,
        cookie: linha.cookie,
        loginBloqueadoAte: linha.login_bloqueado_ate,
        loginEnviadoEm: controle.login_enviado_em,
        hashPainel: linha.hash_painel,
        resultadoPainel: linha.resultado_painel,
        falhasSeguidas: controle.falhas_seguidas,
        cartoes: controle.cartoes,
      } as const;
    });
  }

  salvarSessao(dono: string, cookie: string | null): boolean {
    if (!this.dono(dono)) {
      return false;
    }
    this.ctx.storage.sql.exec("UPDATE sce_estado SET cookie = ? WHERE id = 1", cookie);
    return true;
  }

  bloquearLogin(dono: string, ate: number): boolean {
    if (!this.dono(dono)) {
      return false;
    }
    this.ctx.storage.sql.exec("UPDATE sce_estado SET login_bloqueado_ate = ? WHERE id = 1", ate);
    return true;
  }

  registrarEnvioDeLogin(dono: string, agora: number): boolean {
    if (!this.dono(dono)) {
      return false;
    }
    this.ctx.storage.sql.exec("UPDATE coleta_controle SET login_enviado_em = ? WHERE id = 1", agora);
    return true;
  }

  liberarTrava(dono: string): void {
    this.ctx.storage.sql.exec(
      "UPDATE coleta_controle SET coleta_em_andamento_ate = 0, coleta_dono = NULL WHERE id = 1 AND coleta_dono = ?",
      dono,
    );
  }

  aplicarPainel(dono: string, cartoes: CartaoPainel[], hash: string): number | null {
    if (!this.dono(dono)) {
      return null;
    }
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const presentes = new Set(cartoes.map((cartao) => cartao.viagem));
      const existentes = new Map(
        sql
          .exec<{
            viagem: string;
            real_un: number | null;
            real_kg: number | null;
            ultima_requisicao: string | null;
          }>("SELECT viagem, real_un, real_kg, ultima_requisicao FROM sce_viagens WHERE estado != 'encerrada'")
          .toArray()
          .map((linha) => [linha.viagem, linha]),
      );
      let mudancas = 0;
      for (const [viagem] of existentes) {
        if (!presentes.has(viagem)) {
          sql.exec("UPDATE sce_viagens SET estado = 'saiu' WHERE viagem = ? AND estado = 'aberta'", viagem);
        }
      }
      for (const cartao of cartoes) {
        const anterior = existentes.get(cartao.viagem);
        if (
          anterior === undefined ||
          anterior.real_un !== cartao.realizado.unidades ||
          anterior.real_kg !== cartao.realizado.kg ||
          anterior.ultima_requisicao !== cartao.ultimaRequisicao
        ) {
          mudancas += 1;
        }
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
      return mudancas;
    });
  }

  marcarPainel(dono: string, resultado: "layout_mudou", hash: string): boolean {
    if (!this.dono(dono)) {
      return false;
    }
    this.ctx.storage.sql.exec(
      "UPDATE sce_estado SET hash_painel = ?, resultado_painel = ? WHERE id = 1",
      hash,
      resultado,
    );
    return true;
  }

  viagensSaidas(): string[] {
    return this.ctx.storage.sql
      .exec<{ viagem: string }>("SELECT viagem FROM sce_viagens WHERE estado = 'saiu' ORDER BY viagem")
      .toArray()
      .map((linha) => linha.viagem);
  }

  aplicarEncerradas(dono: string, agora: number, cartoes: CartaoPainel[]): boolean {
    if (!this.dono(dono)) {
      return false;
    }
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
    return true;
  }

  proximoDetalhe(
    dono: string,
    agora: number,
    aceitaVolume: boolean,
    excluidas: readonly string[],
  ): ViagemParaDetalhe | null {
    if (!this.dono(dono)) {
      return null;
    }
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const linhas = sql
        .exec<{ viagem: string; tipo: TipoOperacao; prioridade: number }>(
          `SELECT viagem, tipo, prioridade FROM (
             SELECT viagem, tipo, tentado_em, detalhe_lido_em, CASE
               WHEN detalhe_lido_em IS NULL THEN 0
               WHEN IFNULL(real_un, -1) != IFNULL(det_real_un, -1) OR IFNULL(real_kg, -1) != IFNULL(det_real_kg, -1) OR IFNULL(ultima_requisicao, '') != IFNULL(det_ult_req, '') THEN 1
               WHEN detalhe_lido_em < ? THEN 2
               ELSE 3 END AS prioridade
             FROM sce_viagens
             WHERE estado = 'aberta' AND (? = 1 OR tipo != 'volume')
           ) WHERE prioridade < 3
           ORDER BY prioridade ASC, CASE WHEN prioridade = 2 THEN detalhe_lido_em ELSE tentado_em END ASC, viagem ASC`,
          agora - RELEITURA_DETALHE_MS,
          aceitaVolume ? 1 : 0,
        )
        .toArray();
      const escolhida = linhas.find((linha) => !excluidas.includes(linha.viagem));
      if (escolhida === undefined) {
        return null;
      }
      sql.exec("UPDATE sce_viagens SET tentado_em = ? WHERE viagem = ?", agora, escolhida.viagem);
      return { viagem: escolhida.viagem, tipo: escolhida.tipo };
    });
  }

  gravarDetalhe(
    dono: string,
    agora: number,
    viagem: string,
    poroes: string,
    producao: string,
    carga: string | null,
  ): boolean {
    if (!this.dono(dono)) {
      return false;
    }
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
    return true;
  }

  fecharCiclo(
    dono: string,
    agora: number,
    fonte: StatusFonte,
    painelOk: boolean,
    motivo: MotivoFalha | null,
    cartoes: number | null,
  ): ResultadoDoFechamento {
    if (!this.dono(dono)) {
      return "sem_trava";
    }
    let resultado: ResultadoDoFechamento = "fechado";
    let fonteFinal: StatusFonte = fonte;
    let motivoFinal: MotivoFalha | null = fonte === "ok" ? null : motivo;
    try {
      this.ctx.storage.transactionSync(() => {
        this.concluirCiclo(agora, fonte, painelOk);
      });
    } catch (erro) {
      if (!(erro instanceof RangeError)) {
        throw erro;
      }
      this.ctx.storage.sql.exec(
        "UPDATE sce_estado SET verificado_em = ?, fonte = 'layout_mudou' WHERE id = 1",
        agora,
      );
      resultado = "corpo_grande";
      fonteFinal = "layout_mudou";
      motivoFinal = "layout_mudou";
    }
    this.ctx.storage.sql.exec(
      "UPDATE coleta_controle SET falhas_seguidas = CASE WHEN ? = 1 AND ? = 0 THEN 0 ELSE MIN(falhas_seguidas + 1, 100000) END, motivo = ?, cartoes = COALESCE(?, cartoes) WHERE id = 1",
      painelOk ? 1 : 0,
      resultado === "fechado" ? 0 : 1,
      fonteFinal === "ok" ? null : motivoFinal,
      cartoes,
    );
    return resultado;
  }

  registrarExecucao(linha: LinhaDeExecucao): void {
    const resultado = resultadoConhecido(linha.resultado);
    const execucao = idDeExecucaoValido(linha.execucao) ? linha.execucao : null;
    const inicio = inteiroLimitado(linha.inicio, Number.MAX_SAFE_INTEGER);
    if (resultado === null || execucao === null || inicio === null) {
      return;
    }
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM coleta_execucoes WHERE inicio < ?", inicio - RETENCAO_EXECUCOES_MS);
    sql.exec(
      "INSERT INTO coleta_execucoes (execucao, inicio, ms, resultado, motivo, etapa, status_http, requisicoes, login, painel_mudou, cartoes, viagens_detalhe, mudancas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      execucao,
      inicio,
      inteiroLimitado(linha.ms, MAXIMO_MS) ?? 0,
      resultado,
      motivoConhecido(linha.motivo),
      etapaConhecida(linha.etapa),
      statusHttpValido(linha.statusHttp),
      inteiroLimitado(linha.requisicoes, MAXIMO_CONTADOR) ?? 0,
      linha.login ? 1 : 0,
      linha.painelMudou ? 1 : 0,
      inteiroLimitado(linha.cartoes, MAXIMO_CONTADOR),
      JSON.stringify(viagensValidas(linha.viagensDetalhe)),
      inteiroLimitado(linha.mudancas, MAXIMO_CONTADOR) ?? 0,
    );
  }

  saude(agora: number): SaudeDaColeta {
    const sql = this.ctx.storage.sql;
    const janela = agora - JANELA_SAUDE_MS;
    const contagem: Record<ResultadoExecucao, number> = {
      ok: 0,
      sem_mudanca: 0,
      falhou: 0,
      layout_mudou: 0,
      sem_credencial: 0,
      ignorada: 0,
    };
    for (const linha of sql
      .exec<{ resultado: string; total: number }>(
        "SELECT resultado, COUNT(*) AS total FROM coleta_execucoes WHERE inicio >= ? GROUP BY resultado",
        janela,
      )
      .toArray()) {
      const resultado = resultadoConhecido(linha.resultado);
      if (resultado !== null) {
        contagem[resultado] = linha.total;
      }
    }
    const motivos: Record<string, number> = {};
    for (const linha of sql
      .exec<{ motivo: string; total: number }>(
        "SELECT motivo, COUNT(*) AS total FROM coleta_execucoes WHERE inicio >= ? AND motivo IS NOT NULL GROUP BY motivo ORDER BY total DESC, motivo ASC",
        janela,
      )
      .toArray()) {
      if (motivoConhecido(linha.motivo) !== null) {
        motivos[linha.motivo] = linha.total;
      }
    }
    const estado = sql
      .exec<{ cookie: string | null; login_bloqueado_ate: number; lido_em: number | null }>(
        "SELECT cookie, login_bloqueado_ate, lido_em FROM sce_estado WHERE id = 1",
      )
      .one();
    const controle = sql
      .exec<{ falhas_seguidas: number }>("SELECT falhas_seguidas FROM coleta_controle WHERE id = 1")
      .one();
    const ultima = sql
      .exec<{ inicio: number }>("SELECT inicio FROM coleta_execucoes ORDER BY id DESC LIMIT 1")
      .toArray()[0];
    const execucoes = sql
      .exec<{
        execucao: string;
        inicio: number;
        ms: number;
        resultado: string;
        motivo: string | null;
        etapa: string | null;
        status_http: number | null;
        requisicoes: number;
        login: number;
        painel_mudou: number;
        cartoes: number | null;
        viagens_detalhe: string;
        mudancas: number;
      }>(
        "SELECT execucao, inicio, ms, resultado, motivo, etapa, status_http, requisicoes, login, painel_mudou, cartoes, viagens_detalhe, mudancas FROM coleta_execucoes ORDER BY id DESC LIMIT ?",
        MAXIMO_EXECUCOES_NA_SAUDE,
      )
      .toArray()
      .map((linha) => ({
        id: linha.execucao,
        inicio: formatarData(linha.inicio),
        ms: linha.ms,
        resultado: linha.resultado,
        motivo: linha.motivo,
        etapa: linha.etapa,
        status_http: linha.status_http,
        requisicoes: linha.requisicoes,
        login: linha.login === 1,
        painel_mudou: linha.painel_mudou === 1,
        cartoes: linha.cartoes,
        viagens_detalhe: lerViagens(linha.viagens_detalhe),
        mudancas: linha.mudancas,
      }));
    return {
      agora: formatarData(agora),
      intervalo_coleta_s: INTERVALO_COLETA_S,
      ultima_execucao: ultima === undefined ? null : formatarData(ultima.inicio),
      ultima_leitura_boa: estado.lido_em === null ? null : formatarData(estado.lido_em),
      falhas_seguidas: controle.falhas_seguidas,
      login_bloqueado_ate: estado.login_bloqueado_ate > agora ? formatarData(estado.login_bloqueado_ate) : null,
      sessao_sce: estado.cookie !== null,
      fila_recebida_em: this.filaRecebidaEm(),
      contagem_24h: contagem,
      motivos_24h: motivos,
      execucoes,
    };
  }

  private filaRecebidaEm(): string | null {
    const linha = this.ctx.storage.sql
      .exec<{ recebido_em: number }>("SELECT recebido_em FROM fila_vports WHERE id = 1")
      .toArray()[0];
    return linha === undefined ? null : formatarData(linha.recebido_em);
  }

  guardarFila(remessa: RemessaParaGuardar, agora: number): boolean {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const atual = sql.exec<{ gerado_em: number }>("SELECT gerado_em FROM fila_vports WHERE id = 1").toArray()[0];
      if (atual !== undefined && remessa.geradoEm < atual.gerado_em) {
        return false;
      }
      sql.exec(
        "INSERT INTO fila_vports (id, gerado_texto, gerado_em, recebido_em, fontes, navios) VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET gerado_texto = excluded.gerado_texto, gerado_em = excluded.gerado_em, recebido_em = excluded.recebido_em, fontes = excluded.fontes, navios = excluded.navios",
        remessa.geradoTexto,
        remessa.geradoEm,
        agora,
        remessa.fontes,
        remessa.navios,
      );
      return true;
    });
  }

  filaAtual(): FilaGuardada | null {
    const linha = this.ctx.storage.sql
      .exec<FilaGuardada>("SELECT gerado_texto, gerado_em, recebido_em, fontes, navios FROM fila_vports WHERE id = 1")
      .toArray()[0];
    return linha ?? null;
  }

  situacaoSemDados(): { motivo: MotivoFalha | null; falhas_seguidas: number; ultima_execucao: string | null } {
    const sql = this.ctx.storage.sql;
    const controle = sql
      .exec<{ falhas_seguidas: number; motivo: string | null }>(
        "SELECT falhas_seguidas, motivo FROM coleta_controle WHERE id = 1",
      )
      .one();
    const ultima = sql
      .exec<{ inicio: number }>("SELECT inicio FROM coleta_execucoes ORDER BY id DESC LIMIT 1")
      .toArray()[0];
    return {
      motivo: motivoConhecido(controle.motivo),
      falhas_seguidas: inteiroLimitado(controle.falhas_seguidas, MAXIMO_CONTADOR) ?? 0,
      ultima_execucao: ultima === undefined ? null : formatarData(ultima.inicio),
    };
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
    const controle = this.ctx.storage.sql
      .exec<{ falhas_seguidas: number; motivo: string | null }>(
        "SELECT falhas_seguidas, motivo FROM coleta_controle WHERE id = 1",
      )
      .one();
    const fonte = linha.fonte ?? "ok";
    return comporAgora(linha.corpo, linha.lido_em, linha.verificado_em ?? linha.lido_em, fonte, {
      motivo: fonte === "ok" ? null : motivoConhecido(controle.motivo),
      falhasSeguidas: controle.falhas_seguidas,
      intervaloColetaS: INTERVALO_COLETA_S,
    });
  }

  private concluirCiclo(agora: number, fonte: StatusFonte, painelOk: boolean): void {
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
