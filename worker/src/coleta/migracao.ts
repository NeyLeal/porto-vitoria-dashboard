const TABELAS_DE_ACESSO = [
  "CREATE TABLE IF NOT EXISTS tentativas (nome TEXT PRIMARY KEY, falhas INTEGER NOT NULL, expira_em INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS tentativas_expira ON tentativas (expira_em)",
  "CREATE TABLE IF NOT EXISTS revogadas (id TEXT PRIMARY KEY, expira_em INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS revogadas_expira ON revogadas (expira_em)",
  "CREATE TABLE IF NOT EXISTS acessos (id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, usuario TEXT NOT NULL, resultado TEXT NOT NULL, ip TEXT, navegador TEXT)",
  "CREATE INDEX IF NOT EXISTS acessos_em ON acessos (em)",
];

const TABELA_DA_FILA = [
  "CREATE TABLE IF NOT EXISTS fila_vports (id INTEGER PRIMARY KEY CHECK (id = 1), gerado_texto TEXT NOT NULL, gerado_em INTEGER NOT NULL, recebido_em INTEGER NOT NULL, fontes TEXT NOT NULL, navios TEXT NOT NULL)",
];

const TABELAS_DESCARTADAS = ["coleta_fontes", "coleta_estado"];

const TABELAS_DO_SCE = [
  "CREATE TABLE IF NOT EXISTS sce_estado (id INTEGER PRIMARY KEY CHECK (id = 1), cookie TEXT, login_bloqueado_ate INTEGER NOT NULL DEFAULT 0, hash_painel TEXT, resultado_painel TEXT, corpo TEXT, sujo INTEGER NOT NULL DEFAULT 0, lido_em INTEGER, verificado_em INTEGER, fonte TEXT)",
  "INSERT OR IGNORE INTO sce_estado (id) VALUES (1)",
  "CREATE TABLE IF NOT EXISTS sce_viagens (viagem TEXT PRIMARY KEY, nome_sce TEXT NOT NULL, navio TEXT NOT NULL, tipo TEXT NOT NULL, operador TEXT, berco TEXT, terminal TEXT, inicio TEXT, ultima_requisicao TEXT, etiqueta TEXT, carga_porao TEXT, prev_un INTEGER, prev_kg INTEGER, real_un INTEGER, real_kg INTEGER, saldo_un INTEGER, saldo_kg INTEGER, estado TEXT NOT NULL, encerrada_em INTEGER, detalhe_lido_em INTEGER, det_real_un INTEGER, det_real_kg INTEGER, det_ult_req TEXT, tentado_em INTEGER NOT NULL DEFAULT 0, poroes TEXT NOT NULL DEFAULT '[]', producao TEXT NOT NULL DEFAULT '[]')",
  "CREATE TABLE IF NOT EXISTS coleta_controle (id INTEGER PRIMARY KEY CHECK (id = 1), coleta_em_andamento_ate INTEGER NOT NULL DEFAULT 0, coleta_dono TEXT, login_enviado_em INTEGER NOT NULL DEFAULT 0, falhas_seguidas INTEGER NOT NULL DEFAULT 0, motivo TEXT, cartoes INTEGER)",
  "INSERT OR IGNORE INTO coleta_controle (id) VALUES (1)",
  "CREATE TABLE IF NOT EXISTS coleta_execucoes (id INTEGER PRIMARY KEY AUTOINCREMENT, execucao TEXT NOT NULL, inicio INTEGER NOT NULL, ms INTEGER NOT NULL, resultado TEXT NOT NULL, motivo TEXT, etapa TEXT, status_http INTEGER, requisicoes INTEGER NOT NULL, login INTEGER NOT NULL, painel_mudou INTEGER NOT NULL, cartoes INTEGER, viagens_detalhe TEXT NOT NULL, mudancas INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS coleta_execucoes_inicio ON coleta_execucoes (inicio)",
];

export function prepararEsquema(sql: SqlStorage): void {
  for (const comando of TABELAS_DE_ACESSO) {
    sql.exec(comando);
  }
  for (const tabela of TABELAS_DESCARTADAS) {
    sql.exec(`DROP TABLE IF EXISTS ${tabela}`);
  }
  for (const comando of TABELAS_DO_SCE) {
    sql.exec(comando);
  }
  for (const comando of TABELA_DA_FILA) {
    sql.exec(comando);
  }
}
