import { CONTENT_SECURITY_POLICY } from "./constantes.ts";

export const MENSAGENS = {
  entrada_invalida: "Informe usuário e senha.",
  credenciais_invalidas: "Usuário ou senha inválidos.",
  bloqueado: "Muitas tentativas. Tente de novo em 15 minutos.",
  sem_sessao: "Sua sessão expirou. Entre de novo.",
  proibido: "Acesso restrito.",
  origem_invalida: "Origem não permitida.",
  sem_dados: "Ainda não há dados. Tente em alguns minutos.",
  nao_encontrado: "Recurso não encontrado.",
  metodo_nao_permitido: "Método não permitido.",
  erro_interno: "Erro interno. Tente de novo em instantes.",
  sem_autorizacao: "Sem autorização.",
  corpo_grande: "Corpo grande demais.",
} as const;

export function erro(
  status: number,
  codigo: keyof typeof MENSAGENS,
  opcoes?: { cabecalhos?: Record<string, string>; mensagem?: string },
): Response {
  return Response.json(
    { erro: codigo, mensagem: opcoes?.mensagem ?? MENSAGENS[codigo] },
    { status, headers: opcoes?.cabecalhos },
  );
}

export function comCabecalhosDeSeguranca(resposta: Response, api: boolean): Response {
  const cabecalhos = new Headers(resposta.headers);
  cabecalhos.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  cabecalhos.set("X-Content-Type-Options", "nosniff");
  cabecalhos.set("Referrer-Policy", "no-referrer");
  cabecalhos.set("Strict-Transport-Security", "max-age=31536000");
  if (api) {
    cabecalhos.set("Cache-Control", "no-store");
  }
  return new Response(resposta.body, {
    status: resposta.status,
    statusText: resposta.statusText,
    headers: cabecalhos,
  });
}

export function formatarData(ms: number): string {
  return `${new Date(ms - 3 * 3600000).toISOString().slice(0, 19)}-03:00`;
}
