'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STAGES } from '@/lib/crm';
import { containsSensitive } from '@/lib/pii';
import { etToday } from '@/lib/kpi';
import { sendLeadEmail } from '@/lib/email';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function backTo(f: FormData) {
  const r = String(f.get('returnTo') ?? '');
  return /^\/(ceo|agent)(\/|$)/.test(r) ? r : '/portal';
}
const go = (path: string, k: 'ok' | 'err', m: string) => `${path.split('?')[0]}?${k}=${encodeURIComponent(m)}`;

/** Lee el lead con la sesión del usuario (solo columnas sin contacto): RLS garantiza que el agente solo accede a los suyos. */
async function leadAccess(sb: any, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await sb.from('leads').select('id,stage,lead_type,full_name,assigned_agent_id,annualized_premium').eq('id', id).maybeSingle();
  return data as any;
}

async function levels(admin: any, agentId: string | null) {
  const { data: st } = await admin.from('agency_settings').select('ceo_comp_level').eq('id', 1).maybeSingle();
  const ceo = Number(st?.ceo_comp_level ?? 90);
  if (!agentId) return { ceo, agent: ceo };
  const { data: a } = await admin.from('agents').select('comp_level').eq('id', agentId).maybeSingle();
  return { ceo, agent: Number(a?.comp_level ?? 75) };
}

/** Mantiene policies alineada con la etapa del lead: es lo que alimenta KPIs y overrides. */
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

/** Núcleo del cambio de etapa. Devuelve un mensaje de error o null si todo salió bien. */
async function applyStage(sb: any, profile: any, id: string, stage: string, premium: number | null): Promise<string | null> {
  if (!(STAGES as readonly string[]).includes(stage)) return 'Etapa inválida.';
  const lead = await leadAccess(sb, id);
  if (!lead) return 'No tienes acceso a este lead.';
  if (premium !== null && (!Number.isFinite(premium) || premium < 0 || premium > 1_000_000)) return 'La prima anualizada no es válida.';
  const ap = premium ?? (Number(lead.annualized_premium) || 0);
  if (stage === 'Póliza Emitida' && lead.lead_type === 'client' && !(ap > 0)) return 'Para marcar Póliza Emitida indica la prima anualizada (AP).';
  const patch: Record<string, unknown> = { stage };
  if (premium !== null) patch.annualized_premium = premium;
  const admin = supabaseAdmin();
  const { error } = await admin.from('leads').update(patch).eq('id', id);
  if (error) return 'No se pudo guardar el cambio.';
  const kpiNote = await syncPolicy(admin, lead, stage, ap);
  await admin.from('messages').insert({
    lead_id: id, channel: 'note', sender_type: 'system',
    body: `Etapa: ${lead.stage} → ${stage} (por ${profile.full_name})${ap ? ` · AP $${ap}` : ''}${kpiNote}`,
  });
  return null;
}

export async function changeStage(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const raw = String(f.get('annualized_premium') ?? '').trim();
  const err = await applyStage(sb, profile, String(f.get('leadId') ?? ''), String(f.get('stage') ?? ''), raw ? Number(raw) : null);
  redirect(err ? go(to, 'err', err) : go(to, 'ok', 'Etapa actualizada.'));
}

/** Arrastrar y soltar en el pipeline. */
export async function moveStage(id: string, stage: string, premium?: number | null): Promise<{ ok: boolean; error?: string }> {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const err = await applyStage(sb, profile, String(id), String(stage), premium ?? null);
  return err ? { ok: false, error: err } : { ok: true };
}

export async function reassignLead(f: FormData) {
  const { profile } = await requireRole(['ceo']);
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
  const { data: before } = await admin.from('leads').select('assigned_agent_id').eq('id', id).maybeSingle();
  const { error } = await admin.from('leads').update({ assigned_agent_id: agentId || null, assigned_at: agentId ? new Date().toISOString() : null, alerted_at: null }).eq('id', id);
  if (error) redirect(go(to, 'err', 'No se pudo reasignar.'));
  const { data: pol } = await admin.from('policies').select('id').eq('lead_id', id).maybeSingle();
  if (pol) {
    const lv = await levels(admin, agentId || null);
    await admin.from('policies').update({ agent_id: agentId || null, agent_comp_level: lv.agent }).eq('id', pol.id);
  }
  // Las tareas pendientes del agente anterior pasan al nuevo (o al CEO si queda sin agente)
  if (before?.assigned_agent_id && before.assigned_agent_id !== agentId) {
    const ids = [before.assigned_agent_id, agentId].filter(Boolean);
    const { data: ag } = await admin.from('agents').select('id,profile_id').in('id', ids);
    const profileOf = (x: string) => (ag ?? []).find((a: any) => a.id === x)?.profile_id as string | undefined;
    const from = profileOf(before.assigned_agent_id), next = agentId ? profileOf(agentId) : profile.id;
    if (from && next) await admin.from('lead_tasks').update({ assigned_to: next }).eq('lead_id', id).eq('assigned_to', from).is('done_at', null);
  }
  await admin.from('messages').insert({ lead_id: id, channel: 'note', sender_type: 'system', body: `Reasignado a: ${label} (por ${profile.full_name})` });
  redirect(go(to, 'ok', 'Lead reasignado.'));
}

export async function addNote(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  const body = String(f.get('body') ?? '').trim().slice(0, 2000);
  if (!body) redirect(go(to, 'err', 'Escribe una nota.'));
  if (containsSensitive(body)) redirect(go(to, 'err', 'Parece un SSN o una tarjeta. No lo guardes aquí: esa información se captura solo en la e-App oficial de la aseguradora.'));
  if (!(await leadAccess(sb, id))) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
  const { error } = await supabaseAdmin().from('messages').insert({ lead_id: id, channel: 'note', sender_type: 'agent', body: `[${profile.full_name}] ${body}` });
  if (error) redirect(go(to, 'err', 'No se pudo guardar la nota.'));
  redirect(go(to, 'ok', 'Nota guardada.'));
}

/** Envía un correo al lead SIN mostrar su dirección: sale desde la agencia, con pie legal, y queda en el historial. */
export async function sendLeadMessage(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  const subject = String(f.get('subject') ?? '').trim().slice(0, 150);
  const body = String(f.get('body') ?? '').trim().slice(0, 4000);
  if (!subject || !body) redirect(go(to, 'err', 'Escribe el asunto y el mensaje.'));
  if (containsSensitive(`${subject} ${body}`)) redirect(go(to, 'err', 'Parece un SSN o una tarjeta. No lo envíes por correo: esa información va solo en la e-App oficial de la aseguradora.'));
  if (!(await leadAccess(sb, id))) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
  const admin = supabaseAdmin();
  const { data: l } = await admin.from('leads').select('email,email_consent,unsubscribed,unsubscribe_token,qualification_data').eq('id', id).maybeSingle();
  if (!l?.email_consent) redirect(go(to, 'err', 'Este lead no autorizó recibir correos.'));
  if (l.unsubscribed) redirect(go(to, 'err', 'Este lead se dio de baja: no se le pueden enviar correos.'));
  const { data: settings } = await admin.from('agency_settings').select('*').eq('id', 1).maybeSingle();
  const r = await sendLeadEmail({ leadId: id, to: l.email, subject, body, token: l.unsubscribe_token, settings, replyTo: profile.email, language: l.qualification_data?.language === 'en' ? 'en' : 'es' });
  if (!r.sent) redirect(go(to, 'err', 'No se pudo enviar el correo. Revisa la configuración de Resend.'));
  await admin.from('messages').insert({ lead_id: id, channel: 'email', sender_type: 'agent', subject, body: `Enviado por ${profile.full_name}\n\n${r.fullText}`, resend_message_id: r.resendId ?? null });
  redirect(go(to, 'ok', 'Correo enviado. Las respuestas llegarán a tu correo.'));
}

/** El lead contestó por correo, teléfono u otro medio: se detienen los seguimientos automáticos. */
export async function markReplied(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  if (!(await leadAccess(sb, id))) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
  const admin = supabaseAdmin();
  const { error } = await admin.from('messages').insert({ lead_id: id, channel: 'note', sender_type: 'lead', body: `El lead respondió (registrado por ${profile.full_name}). Seguimientos automáticos detenidos.` });
  if (error) redirect(go(to, 'err', 'No se pudo registrar la respuesta.'));
  await admin.from('leads').update({ followup_step: 3 }).eq('id', id);
  await admin.from('ai_outbox').update({ status: 'rejected', decided_by: profile.id }).eq('lead_id', id).eq('status', 'pending');
  redirect(go(to, 'ok', 'Respuesta registrada: ya no recibirá seguimientos automáticos.'));
}

/** Muestra el teléfono 10 minutos y deja constancia. Solo si el lead autorizó llamadas (el CEO puede verlo siempre). */
export async function revealPhone(f: FormData) {
  const { sb, profile } = await requireRole(['ceo', 'agent']);
  const to = backTo(f);
  const id = String(f.get('leadId') ?? '');
  if (!(await leadAccess(sb, id))) redirect(go(to, 'err', 'No tienes acceso a este lead.'));
  const admin = supabaseAdmin();
  const { data: l } = await admin.from('leads').select('phone,tcpa_consent').eq('id', id).maybeSingle();
  if (!l?.phone) redirect(go(to, 'err', 'Este lead no dejó teléfono.'));
  if (profile.role === 'agent' && !l.tcpa_consent) redirect(go(to, 'err', 'Este lead no autorizó llamadas ni Zoom. Contáctalo por correo.'));
  await admin.from('contact_reveals').insert({ lead_id: id, profile_id: profile.id, kind: 'phone' });
  await admin.from('messages').insert({ lead_id: id, channel: 'note', sender_type: 'system', body: `${profile.full_name} consultó el teléfono` });
  redirect(go(to, 'ok', 'Teléfono visible durante 10 minutos.'));
}
