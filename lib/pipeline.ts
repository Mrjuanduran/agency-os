import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { COLUMN_SIZE, PAGE_SIZE, PIPE_COLS, STAGES, type Filters } from './crm';

/** El CEO puede buscar por correo o teléfono: la coincidencia se resuelve en el servidor y solo devuelve identificadores. */
export async function contactMatches(q: string): Promise<string[] | null> {
  const digits = q.replace(/\D/g, '');
  const isPhone = /^[\d\s()+.-]+$/.test(q) && digits.length >= 4;
  if (!q.includes('@') && !isPhone) return null;
  const pattern = `%${(isPhone ? digits : q).replace(/[\\%_]/g, '\\$&')}%`;
  const { data } = await supabaseAdmin().from('leads').select('id').ilike(isPhone ? 'phone_norm' : 'email', pattern).limit(200);
  return (data ?? []).map((x: any) => x.id as string);
}

export function applyFilters(query: any, f: Filters, ids: string[] | null) {
  let q = query;
  if (f.type) q = q.eq('lead_type', f.type);
  if (f.label) q = q.eq('score_label', f.label);
  if (f.agent === 'none') q = q.is('assigned_agent_id', null);
  else if (f.agent) q = q.eq('assigned_agent_id', f.agent);
  if (ids) q = q.in('id', ids);
  else if (f.q) q = q.ilike('full_name', `%${f.q.replace(/[\\%_]/g, '\\$&')}%`);
  return q;
}

/** Lee el pipeline con la sesión del usuario (RLS): lista paginada, o las primeras tarjetas y el total real de cada etapa. */
export async function loadPipeline(sb: any, f: Filters, view: 'k' | 'l', isCeo: boolean) {
  const ids = isCeo && f.q ? await contactMatches(f.q) : null;
  const base = () => applyFilters(sb.from('leads').select(PIPE_COLS, { count: 'exact' }), f, ids)
    .order('score', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).order('id');
  if (view === 'l') {
    const from = (f.page - 1) * PAGE_SIZE;
    let q = base();
    if (f.stage) q = q.eq('stage', f.stage);
    const { data, count, error } = await q.range(from, from + PAGE_SIZE - 1);
    // pedir una página que ya no existe devuelve error: se muestra vacía con el enlace para volver
    return { leads: (error ? [] : data ?? []) as any[], total: count ?? 0, counts: {} as Record<string, number> };
  }
  const stages = f.stage ? [f.stage] : [...STAGES];
  const results = await Promise.all(stages.map((s) => base().eq('stage', s).limit(COLUMN_SIZE)));
  const counts: Record<string, number> = {};
  const leads: any[] = [];
  results.forEach((r: any, i: number) => { counts[stages[i]] = r.count ?? 0; leads.push(...(r.data ?? [])); });
  return { leads, total: Object.values(counts).reduce((a, b) => a + b, 0), counts };
}
