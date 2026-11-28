export type Range = 'hoy' | 'semana' | 'mes';
export const RANGES: [Range, string, number][] = [['hoy', 'Hoy', 1], ['semana', 'Esta semana', 7], ['mes', 'Este mes', 30]];

export const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
export const etToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // YYYY-MM-DD

export function addDays(d: string, n: number) {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Instante UTC (ISO) en que empieza el día `d` en hora de Nueva York (maneja horario de verano). */
export function etMidnightIso(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, day, 5, 0, 0); // medianoche EST
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(guess)));
  if (hour === 1) guess -= 3600000; // EDT
  return new Date(guess).toISOString();
}

export const parseRange = (v?: string): Range => (v === 'hoy' || v === 'semana' ? v : 'mes');
export function rangeInfo(r: Range) {
  const days = RANGES.find((x) => x[0] === r)![2];
  const date = addDays(etToday(), -(days - 1));
  return { days, date, iso: etMidnightIso(date) };
}

export function licenseChip(exp: string | null): [string, string] {
  if (!exp) return ['Sin fecha de licencia', 'bg-slate-500/15 text-slate-300'];
  const days = Math.ceil((new Date(exp + 'T12:00:00Z').getTime() - new Date(etToday() + 'T12:00:00Z').getTime()) / 86400000);
  if (days < 0) return ['Licencia vencida', 'bg-red-500/15 text-red-300'];
  if (days < 60) return [`Vence en ${days} d`, 'bg-amber-500/15 text-amber-300'];
  return ['Licencia vigente', 'bg-emerald-500/15 text-emerald-300'];
}

export const persistenceTone = (v: number): [string, string] =>
  v >= 90 ? ['bg-emerald-500/15 text-emerald-300', 'Saludable'] : v >= 80 ? ['bg-amber-500/15 text-amber-300', 'Atención'] : ['bg-red-500/15 text-red-300', 'En riesgo'];
