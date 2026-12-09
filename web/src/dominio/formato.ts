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

const formatadorNumero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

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

export function formatarDia(dia: string): string {
  const [ano, mes, diaDoMes] = dia.split('-');
  return ano === undefined || mes === undefined || diaDoMes === undefined ? dia : `${diaDoMes}/${mes}`;
}

export function formatarNumero(valor: number | null): string {
  return valor === null ? SEM_VALOR : formatadorNumero.format(valor);
}

export function formatarHoras(valor: number | null): string {
  return valor === null ? SEM_VALOR : `${formatadorNumero.format(valor)} h`;
}

export function formatarPorcentagem(valor: number | null): string {
  return valor === null ? SEM_VALOR : `${formatadorNumero.format(valor)}%`;
}

export function limparTextoGrafico(valor: string): string {
  return Array.from(valor, (caractere) => {
    const codigo = caractere.charCodeAt(0);
    return codigo < 32 || codigo === 127 || caractere === '{' || caractere === '}' ? ' ' : caractere;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}
