'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { containsSensitive } from '@/lib/pii';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (f: FormData) => {
  const r = String(f.get('returnTo') ?? '');
  return /^\/(ceo|agent)(\/|$)/.test(r) ? r.split('?')[0] : '/portal';
};
const go = (path: string, k: 'ok' | 'err', m: string) => `${path}?${k}=${encodeURIComponent(m)}`;

export async function createTask(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = back(f);
  const title = String(f.get('title') ?? '').trim().slice(0, 200);
  const leadId = String(f.get('leadId') ?? '');
  const due = new Date(String(f.get('due_iso') ?? ''));
  if (!title) redirect(go(to, 'err', 'Escribe qué hay que hacer.'));
  if (Number.isNaN(due.getTime()) || due.getTime() < Date.now() - 864e5 || due.getTime() > Date.now() + 730 * 864e5) redirect(go(to, 'err', 'Elige una fecha y hora válidas.'));
  if (containsSensitive(title)) redirect(go(to, 'err', 'Parece un SSN o una tarjeta. No lo guardes aquí.'));

  const admin = supabaseAdmin();
  let agentProfile: string | null = null;
  if (leadId) {
    if (!UUID.test(leadId)) redirect(go(to, 'err', 'Lead no válido.'));
    const { data: lead } = await sb.from('leads').select('id,assigned_agent_id').eq('id', leadId).maybeSingle(); // RLS
    if (!lead) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
    if (lead!.assigned_agent_id) {
      const { data: a } = await admin.from('agents').select('profile_id').eq('id', lead!.assigned_agent_id).maybeSingle();
      agentProfile = a?.profile_id ?? null;
    }
  }
  let assignee = profile.id; // un agente solo se crea tareas a sí mismo
  if (profile.role === 'ceo') {
    const chosen = String(f.get('assignee') ?? '');
    if (UUID.test(chosen)) {
      const { data: p } = await admin.from('profiles').select('id,role').eq('id', chosen).maybeSingle();
      if (!p || (p.role !== 'ceo' && p.role !== 'agent')) redirect(go(to, 'err', 'No se puede asignar a esa persona.'));
      assignee = chosen;
    } else if (agentProfile) assignee = agentProfile;
  }
  const { error } = await admin.from('lead_tasks').insert({ lead_id: leadId || null, title, due_at: due.toISOString(), assigned_to: assignee, created_by: profile.id });
  if (error) redirect(go(to, 'err', 'No se pudo guardar la tarea.'));
  redirect(go(to, 'ok', 'Tarea creada.'));
}

export async function updateTask(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = back(f);
  const id = String(f.get('taskId') ?? '');
  const op = String(f.get('op') ?? '');
  if (!UUID.test(id)) redirect(go(to, 'err', 'Tarea no válida.'));
  const { data: task } = await sb.from('lead_tasks').select('id,assigned_to,created_by').eq('id', id).maybeSingle(); // RLS
  if (!task) redirect(go(to, 'err', 'No tienes acceso a esta tarea.'));
  const admin = supabaseAdmin();
  if (op === 'delete') {
    if (profile.role !== 'ceo' && task!.created_by !== profile.id) redirect(go(to, 'err', 'Solo puede borrarla quien la creó.'));
    const { error } = await admin.from('lead_tasks').delete().eq('id', id);
    redirect(error ? go(to, 'err', 'No se pudo borrar.') : go(to, 'ok', 'Tarea borrada.'));
  }
  const done = op === 'done';
  // al reabrir, vuelve a avisar solo si la fecha todavía no ha pasado
  const { error } = await admin.from('lead_tasks').update({ done_at: done ? new Date().toISOString() : null }).eq('id', id);
  redirect(error ? go(to, 'err', 'No se pudo actualizar.') : go(to, 'ok', done ? 'Tarea completada.' : 'Tarea reabierta.'));
}
