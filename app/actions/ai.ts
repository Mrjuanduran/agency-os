'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { deliverOutbox, runBriefing, runTick } from '@/lib/engine';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const go = (k: 'ok' | 'err', m: string) => `/ceo/ai?${k}=${encodeURIComponent(m)}`;

export async function saveAiSettings(f: FormData) {
  await requireRole(['ceo']);
  const start = Number(f.get('office_start')), end = Number(f.get('office_end')), limit = Number(f.get('daily_email_limit'));
  const mode = String(f.get('ai_mode'));
  const days = f.getAll('office_days').map(String).filter((d) => /^[1-7]$/.test(d));
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || start >= end) redirect(go('err', 'El horario no es válido: la hora de inicio debe ser menor que la de cierre.'));
  if (!['supervised', 'auto'].includes(mode) || !days.length || !Number.isInteger(limit) || limit < 1 || limit > 500) redirect(go('err', 'Revisa el modo, los días y el límite diario (1 a 500).'));
  const { error } = await supabaseAdmin().from('agency_settings').update({
    ai_enabled: f.get('ai_enabled') === 'on', ai_mode: mode, office_start: start, office_end: end, office_days: days.sort().join(','), daily_email_limit: limit,
  }).eq('id', 1);
  if (error) redirect(go('err', 'No se pudo guardar la configuración del motor.'));
  revalidatePath('/ceo/ai');
  redirect(go('ok', 'Configuración del motor guardada.'));
}

export async function runTickNow() {
  await requireRole(['ceo']);
  const r: any = await runTick({ force: true }); // "ejecutar ahora" ignora el horario, pero respeta que el motor esté encendido
  if (r.skipped) redirect(go('err', `No se ejecutó: ${r.skipped}.`));
  const n = (k: string) => r[k] ?? {};
  redirect(go('ok', `Ejecutado · alertas ${n('velocidad').agentAlerts ?? 0}+${n('velocidad').unassigned ?? 0} · borradores ${n('seguimiento_leads').queued ?? 0} · enviados ${n('seguimiento_leads').sent ?? 0} · recordatorios a candidatos ${n('candidatos').nudged ?? 0}.`));
}

export async function runBriefingNow() {
  await requireRole(['ceo']);
  const admin = supabaseAdmin();
  const { data: s } = await admin.from('agency_settings').select('*').eq('id', 1).maybeSingle();
  const r: any = await runBriefing(s, true);
  revalidatePath('/ceo'); revalidatePath('/ceo/ai');
  redirect(go('ok', `Briefing generado${r.ceo ? ' y enviado a tu correo' : ' (configura el correo del CEO en Configuración para recibirlo)'}; agentes notificados: ${r.agents ?? 0}.`));
}

export async function decideOutbox(f: FormData) {
  const { profile } = await requireRole(['ceo']);
  const id = String(f.get('id') ?? ''), decision = String(f.get('decision') ?? '');
  if (!UUID.test(id)) redirect(go('err', 'Borrador inválido.'));
  const admin = supabaseAdmin();
  const { data: item } = await admin.from('ai_outbox').select('*').eq('id', id).eq('status', 'pending').maybeSingle();
  if (!item) redirect(go('err', 'Ese borrador ya fue procesado.'));
  if (decision === 'reject') {
    await admin.from('ai_outbox').update({ status: 'rejected', decided_by: profile.id }).eq('id', id);
    await admin.from('leads').update({ followup_step: Number(item.meta?.step ?? 0) + 1, last_followup_at: new Date().toISOString() }).eq('id', item.lead_id); // se salta ese seguimiento
    redirect(go('ok', 'Borrador rechazado: no se enviará ese seguimiento.'));
  }
  const subject = String(f.get('subject') ?? item.subject).trim().slice(0, 150) || item.subject;
  const body = String(f.get('body') ?? item.body).trim().slice(0, 3000) || item.body;
  const { data: s } = await admin.from('agency_settings').select('*').eq('id', 1).maybeSingle();
  const r = await deliverOutbox(admin, s, { id, lead_id: item.lead_id, to_email: item.to_email, subject, body, meta: item.meta }, profile.id);
  redirect(r.sent ? go('ok', 'Correo aprobado y enviado.') : go('err', `No se pudo enviar (${r.reason ?? 'error'}).`));
}
