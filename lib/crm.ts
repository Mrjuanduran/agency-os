export const STAGES = ['Nuevo', 'Calificado por IA', 'Cita Agendada', 'No Show', 'Aplicación Enviada', 'Póliza Emitida'] as const;
export type Stage = (typeof STAGES)[number];

// Clases completas (Tailwind las detecta porque lib/ está en tailwind.config.ts)
export const STAGE_DOT: Record<string, string> = {
  'Nuevo': 'bg-slate-400', 'Calificado por IA': 'bg-sky-400', 'Cita Agendada': 'bg-violet-400',
  'No Show': 'bg-red-400', 'Aplicación Enviada': 'bg-amber-400', 'Póliza Emitida': 'bg-emerald-400',
};
export const STAGE_TEXT: Record<string, string> = {
  'Nuevo': 'text-slate-300', 'Calificado por IA': 'text-sky-300', 'Cita Agendada': 'text-violet-300',
  'No Show': 'text-red-300', 'Aplicación Enviada': 'text-amber-300', 'Póliza Emitida': 'text-emerald-300',
};
export const TYPE_LABEL: Record<string, string> = { client: 'Cliente IUL / LB', recruitment: 'Reclutamiento' };

export const PIPE_COLS = 'id,full_name,email,state,age,monthly_budget,lead_type,stage,assigned_agent_id,created_at,unsubscribed,qualification_data';
export const LEAD_COLS = PIPE_COLS + ',phone,annualized_premium,email_consent,tcpa_consent';

export function ago(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' });
