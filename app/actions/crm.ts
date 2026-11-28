'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STAGES } from '@/lib/crm';
import { containsSensitive } from '@/lib/pii';
import { etToday } from '@/lib/kpi';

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
  const { data } = await sb.from('leads').select('id,stage,lead_type,full_name,assigned_agent_id,annualized_premium').eq('id', id).maybeSingle();
  return data as any;
}


/** Nivel de comisión que aplica a un agente (o el del CEO si la producción es personal). */
async function levels(admin: any, agentId: string | null) {
  const { data: st } = await admin.from('agency_settings').select('ceo_comp_level').eq('id', 1).maybeSingle();
  const ceo = Number(st?.ceo_comp_level ?? 90);
  if (!agentId) return { ceo, agent: ceo };
  const { data: a } = await admin.from('agents').select('comp_level').eq('id', agentId).maybeSingle();
  return { ceo, agent: Number(a?.comp_level ?? 75) };
}

/** Mantiene la tabla policies alineada con la etapa del lead: es lo que alimenta KPIs y overrides. */
async function syncPolicy(admin: any, lead: any, stage: string, ap: number) {
  if (lead.lead_type !== 'client') return '';
  await admin.from('policies').delete().eq('lead_id', lead.id);
  const status = stage === 'Póliza Emitida' ? 'issued' : stage === 'Aplicación Enviada' ? 'underwriting' : null;
  if (!status) return ' · fuera de KPIs';
  if (!(ap > 0)) return ' · sin AP: no cuenta en KPIs';
  const lv = await levels(admin, lead.assigned_agent_id ?? null);
  await admin.from('policies').insert({
    lead_id: lead.id, agent_id: lead.assigned_agent_id ?? null, client_name: lead.full_name,
    annualized_premium: ap, agent_comp_level: lv.agent, ceo_comp_level: lv.ceo, status,
    issued_at: status === 'issued' ? etToday() : null,
  });
  return status === 'issued' ? ' · póliza emitida registrada en KPIs' : ' · en pipeline de underwriting (KPIs)';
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
  const ap = premium ?? (Number(lead.annualized_premium) || 0);
  const kpiNote = await syncPolicy(admin, lead, stage, ap);
  await admin.from('messages').insert({
    lead_id: id, channel: 'note', sender_type: 'system',
    body: `Etapa: ${lead.stage} → ${stage} (por ${profile.full_name})${ap ? ` · AP $${ap}` : ''}${kpiNote}`,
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
  // Si el lead ya tiene póliza (underwriting o emitida), pasa al nuevo agente con su nivel
  const { data: pol } = await admin.from('policies').select('id').eq('lead_id', id).maybeSingle();
  if (pol) {
    const lv = await levels(admin, agentId || null);
    await admin.from('policies').update({ agent_id: agentId || null, agent_comp_level: lv.agent }).eq('id', pol.id);
  }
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
