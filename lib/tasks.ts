import 'server-only';
import { supabaseAdmin } from './supabase/admin';

export type Task = { id: string; lead_id: string | null; title: string; due_at: string; done_at: string | null; assigned_to: string; created_by: string | null; source: string; lead_name: string | null; assignee: string };
const COLS = 'id,lead_id,title,due_at,done_at,assigned_to,created_by,source,leads(full_name)';

/** Tareas visibles para el usuario (RLS). Pendientes por fecha y las últimas completadas. */
export async function loadTasks(sb: any, opts: { leadId?: string; assignedTo?: string } = {}): Promise<Task[]> {
  const scope = (q: any) => {
    if (opts.leadId) q = q.eq('lead_id', opts.leadId);
    if (opts.assignedTo) q = q.eq('assigned_to', opts.assignedTo);
    return q;
  };
  const [open, done] = await Promise.all([
    scope(sb.from('lead_tasks').select(COLS).is('done_at', null)).order('due_at').limit(200),
    scope(sb.from('lead_tasks').select(COLS).not('done_at', 'is', null)).order('done_at', { ascending: false }).limit(20),
  ]);
  const rows: any[] = [...(open.data ?? []), ...(done.data ?? [])];
  const ids = [...new Set(rows.map((r) => r.assigned_to))];
  const { data: people } = ids.length ? await supabaseAdmin().from('profiles').select('id,full_name').in('id', ids) : { data: [] as any[] };
  const names = new Map((people ?? []).map((p: any) => [p.id, p.full_name as string]));
  return rows.map((r) => ({ ...r, lead_name: r.leads?.full_name ?? null, assignee: names.get(r.assigned_to) ?? '—' }));
}

/** Personas a las que el CEO puede asignar una tarea. */
export async function taskAssignees() {
  const { data } = await supabaseAdmin().from('profiles').select('id,full_name').in('role', ['ceo', 'agent']).order('full_name');
  return (data ?? []).map((p: any) => ({ id: p.id as string, label: p.full_name as string }));
}
