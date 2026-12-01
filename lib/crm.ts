export const STAGES = ['Nuevo', 'Calificado por IA', 'Cita Agendada', 'No Show', 'Aplicación Enviada', 'Póliza Emitida'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_DOT: Record<string, string> = {
  'Nuevo': 'bg-slate-400', 'Calificado por IA': 'bg-sky-400', 'Cita Agendada': 'bg-violet-400',
  'No Show': 'bg-red-400', 'Aplicación Enviada': 'bg-amber-400', 'Póliza Emitida': 'bg-emerald-400',
};
export const STAGE_TEXT: Record<string, string> = {
  'Nuevo': 'text-slate-300', 'Calificado por IA': 'text-sky-300', 'Cita Agendada': 'text-violet-300',
  'No Show': 'text-red-300', 'Aplicación Enviada': 'text-amber-300', 'Póliza Emitida': 'text-emerald-300',
};
export const TYPE_LABEL: Record<string, string> = { client: 'Cliente IUL / LB', recruitment: 'Reclutamiento' };
export const SCORE_LABEL: Record<string, string> = { premium: 'Premium', standard: 'Estándar', basic: 'Básico' };
export const SCORE_TONE: Record<string, string> = { premium: 'bg-amber-400/15 text-amber-300', standard: 'bg-sky-400/15 text-sky-300', basic: 'bg-slate-500/20 text-slate-300' };

// Columnas SIN datos de contacto: el correo, el teléfono y el token de baja nunca se leen con la sesión del usuario.
export const PIPE_COLS = 'id,full_name,state,age,monthly_budget,lead_type,stage,assigned_agent_id,created_at,unsubscribed,qualification_data,annualized_premium,score,score_label,dup_of,assigned_at';
export const LEAD_COLS = PIPE_COLS + ',email_consent,tcpa_consent,score_breakdown,scheduled_at,zoom_link';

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

export const PAGE_SIZE = 50;   // vista de lista
export const COLUMN_SIZE = 30; // tarjetas por columna en el kanban
export type Filters = { q: string; type: string; stage: string; agent: string; label: string; page: number };

export function parseFilters(p: Record<string, string | undefined>): Filters {
  return {
    q: String(p.q ?? '').trim().slice(0, 80),
    type: p.type === 'client' || p.type === 'recruitment' ? p.type : '',
    stage: (STAGES as readonly string[]).includes(p.stage ?? '') ? (p.stage as string) : '',
    agent: /^(none|[0-9a-f-]{36})$/i.test(p.agent ?? '') ? (p.agent as string) : '',
    label: p.label && p.label in SCORE_LABEL ? p.label : '',
    page: Math.max(1, Math.min(10000, Math.floor(Number(p.page)) || 1)),
  };
}
export function filterQuery(f: Filters, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ q: f.q, type: f.type, stage: f.stage, agent: f.agent, label: f.label, ...extra })) if (v) p.set(k, v);
  return p.toString();
}
