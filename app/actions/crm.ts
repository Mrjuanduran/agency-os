'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STAGES } from '@/lib/crm';
import { containsSensitive } from '@/lib/pii';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Solo se permite volver a rutas internas del CRM
function backTo(f: FormData) {
  const r = String(f.get('returnTo') ?? '');
  return /^\/(ceo|agent)(\/|$)/.test(r) ? r : '/portal';
}
const go = (path: string, k: 'ok' | 'err', m: string) =>
  `${path.split('?')[0]}?${k}=${encodeURIComponent(m)}`;

/** Lee el lead con la sesión del usuario: RLS garantiza que el agente solo accede a los suyos. */
async function leadAccess(sb: any, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await sb.from('leads').select('id,stage,lead_type').eq('id', id).maybeSingle();
  return data as { id: string; stage: string; lead_type: string } | null;
}

export async function changeStage(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  const stage = String(f.get('stage') ?? '');
  if (!(STAGES as readonly string[]).includes(stage)) redirect(go(to, 'err', 'Etapa inválida.'));
  const lead = await leadAccess(sb, id);
  if (!lead) redirect(go(to, 'err', 'No tienes acceso a este lead.'));

  const raw = String(f.get('annualized_premium') ?? '').trim();
  const premium = raw ? Number(raw) : null;
  if (premium !== null && (!Number.isFinite(premium) || premium < 0 || premium > 1_000_000)) {
    redirect(go(to, 'err', 'La prima anualizada no es válida.'));
  }
  if (stage === 'Póliza Emitida' && lead.lead_type === 'client' && !(premium && premium > 0)) {
    redirect(go(to, 'err', 'Para marcar Póliza Emitida indica la prima anualizada (AP).'));
  }
  const patch: Record<string, unknown> = { stage };
  if (premium !== null) patch.annualized_premium = premium;

  const admin = supabaseAdmin();
  const { error } = await admin.from('leads').update(patch).eq('id', id);
  if (error) redirect(go(to, 'err', 'No se pudo guardar el cambio.'));
  await admin.from('messages').insert({
    lead_id: id, channel: 'note', sender_type: 'system',
    body: `Etapa: ${lead.stage} → ${stage} (por ${profile.full_name})${premium ? ` · AP $${premium}` : ''}`,
  });
  redirect(go(to, 'ok', 'Etapa actualizada.'));
}

export async function reassignLead(f: FormData) {
  const { profile } = await requireRole(['ceo']); // solo el CEO reasigna
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  const agentId = String(f.get('agentId') ?? '');
  if (!UUID.test(id) || (agentId && !UUID.test(agentId))) redirect(go(to, 'err', 'Datos inválidos.'));

  const admin = supabaseAdmin();
  let label = 'Sin asignar';
  if (agentId) {
    const { data: a } = await admin.from('agents').select('id,npn,profiles(full_name)').eq('id', agentId).maybeSingle();
    if (!a) redirect(go(to, 'err', 'Ese agente no existe.'));
    label = a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`;
  }
  const { error } = await admin.from('leads').update({ assigned_agent_id: agentId || null }).eq('id', id);
  if (error) redirect(go(to, 'err', 'No se pudo reasignar.'));
  await admin.from('messages').insert({
    lead_id: id, channel: 'note', sender_type: 'system',
    body: `Reasignado a: ${label} (por ${profile.full_name})`,
  });
  redirect(go(to, 'ok', 'Lead reasignado.'));
}

export async function addNote(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  const body = String(f.get('body') ?? '').trim().slice(0, 2000);
  if (!body) redirect(go(to, 'err', 'Escribe una nota.'));
  if (containsSensitive(body)) {
    redirect(go(to, 'err', 'Parece un SSN o una tarjeta. No lo guardes aquí: esa información se captura solo en la e-App oficial de la aseguradora.'));
  }
  if (!(await leadAccess(sb, id))) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
  const { error } = await supabaseAdmin().from('messages').insert({
    lead_id: id, channel: 'note', sender_type: 'agent', body: `[${profile.full_name}] ${body}`,
  });
  if (error) redirect(go(to, 'err', 'No se pudo guardar la nota.'));
  redirect(go(to, 'ok', 'Nota guardada.'));
}
