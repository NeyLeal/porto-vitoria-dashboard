const ZONA = 'America/Sao_Paulo';

const formatadorDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: ZONA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const formatadorPorcentagem = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export const SEM_VALOR = '—';

export function formatarDataHora(iso: string | null): string {
  if (iso === null) {
    return SEM_VALOR;
  }
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) {
    return SEM_VALOR;
  }
  const partes = new Map<string, string>(
    formatadorDataHora.formatToParts(instante).map((parte): [string, string] => [parte.type, parte.value]),
  );
  const campo = (tipo: string): string => partes.get(tipo) ?? '';
  return `${campo('day')}/${campo('month')}/${campo('year')} ${campo('hour')}:${campo('minute')}`;
}

export function formatarPorcentagem(valor: number | null): string {
  return valor === null ? SEM_VALOR : `${formatadorPorcentagem.format(valor)}%`;
}

export function formatarPorcentagemPorExtenso(valor: number): string {
  return `${formatadorPorcentagem.format(valor)} por cento`;
}

const formatadorHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: ZONA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatarHora(iso: string | null): string {
  if (iso === null) {
    return SEM_VALOR;
  }
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? SEM_VALOR : formatadorHora.format(instante);
}

const PADRAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatarData(data: string | null): string {
  const partes = data === null ? null : PADRAO_DATA.exec(data);
  return partes === null ? SEM_VALOR : `${partes[3] ?? ''}/${partes[2] ?? ''}/${partes[1] ?? ''}`;
}

export function formatarDiaMes(data: string): string {
  const partes = PADRAO_DATA.exec(data);
  return partes === null ? data : `${partes[3] ?? ''}/${partes[2] ?? ''}`;
}

const formatadorNumero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const formatadorHoras = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function formatarNumero(valor: number): string {
  return formatadorNumero.format(valor);
}

export function formatarHoras(horas: number | null): string {
  return horas === null ? SEM_VALOR : `${formatadorHoras.format(horas)} h`;
}
