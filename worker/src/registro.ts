import type { Etapa, MotivoFalha, StatusFonte } from "./coleta/tipos.ts";

const FONTE = "sce";

export interface FalhaRegistrada {
  motivo: MotivoFalha;
  etapa: Etapa;
  status: number;
}

export interface DiagnosticoLogin {
  getStatus: number | null;
  postStatus: number | null;
  cookie: boolean;
  redirInfo: boolean;
  json: boolean;
  tamanho: number | null;
}

function numeroOuNulo(valor: number | null): number | null {
  return valor !== null && Number.isInteger(valor) && valor >= 0 ? valor : null;
}

export function registrarLogin(diagnostico: DiagnosticoLogin, menu: boolean | null): void {
  console.log(
    JSON.stringify({
      fonte: FONTE,
      evento: "login",
      get_status: numeroOuNulo(diagnostico.getStatus),
      post_status: numeroOuNulo(diagnostico.postStatus),
      cookie: diagnostico.cookie,
      redir_info: diagnostico.redirInfo,
      json: diagnostico.json,
      tamanho: numeroOuNulo(diagnostico.tamanho),
      menu: menu,
    }),
  );
}

export function registrarCiclo(status: StatusFonte, milissegundos: number): void {
  console.log(JSON.stringify({ fonte: FONTE, status, ms: milissegundos }));
}

export function registrarFalha(falha: FalhaRegistrada): void {
  const status = Number.isInteger(falha.status) && falha.status > 0 ? falha.status : undefined;
  console.log(JSON.stringify({ fonte: FONTE, motivo: falha.motivo, status, etapa: falha.etapa }));
}
