import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { fmtDate } from './crm';
import { normEmail } from './scoring';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOVABLE = ['Nuevo', 'Calificado por IA', 'Cita Agendada', 'No Show']; // no se retrocede una aplicación o póliza
const COLS = 'id,full_name,stage,score_label,assigned_agent_id,scheduled_at,cal_booking_uid';
export type CalResult = { handled: boolean; reason?: string; leadId?: string };

export function verifyCalSignature(raw: string, signature: string, secret: string) {
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'));
  const given = Buffer.from(signature.trim().toLowerCase());
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const must = <T extends { error: any }>(r: T): T => { if (r.error) throw new Error(r.error.message); return r; };

async function findLead(admin: any, p: any, uid: string) {
  const uids = [uid, p.rescheduleUid].filter(Boolean);
  const byUid = must(await admin.from('leads').select(COLS).in('cal_booking_uid', uids).limit(1)) as any;
  if (byUid.data?.[0]) return byUid.data[0];
  const id = String(p.metadata?.lead_id ?? '');
  if (UUID.test(id)) {
    const r = must(await admin.from('leads').select(COLS).eq('id', id).maybeSingle()) as any;
    if (r.data) return r.data;
  }
  for (const a of Array.isArray(p.attendees) ? p.attendees : []) {
    const email = String(a?.email ?? '').trim().toLowerCase();
    if (!email) continue;
    for (const [col, val] of [['email', email], ['email_norm', normEmail(email)]] as const) {
      const r = must(await admin.from('leads').select(COLS).eq(col, val).order('created_at', { ascending: false }).limit(1)) as any;
      if (r.data?.[0]) return r.data[0];
    }
  }
  return null;
}

async function owner(admin: any, agentId: string | null): Promise<string | null> {
  if (agentId) {
    const { data } = await admin.from('agents').select('profile_id').eq('id', agentId).maybeSingle();
    if (data?.profile_id) return data.profile_id;
  }
  const { data } = await admin.from('profiles').select('id').eq('role', 'ceo').limit(1);
  return data?.[0]?.id ?? null;
}

async function replaceTask(admin: any, lead: any, task: { title: string; due: Date } | null) {
  await admin.from('lead_tasks').delete().eq('lead_id', lead.id).eq('source', 'cal').is('done_at', null);
  if (!task) return;
  const assigned_to = await owner(admin, lead.assigned_agent_id);
  if (assigned_to) await admin.from('lead_tasks').insert({ lead_id: lead.id, assigned_to, source: 'cal', title: task.title.slice(0, 200), due_at: task.due.toISOString() });
}

const note = (admin: any, leadId: string, body: string) => admin.from('messages').insert({ lead_id: leadId, channel: 'note', sender_type: 'system', body });

/** Refleja en el CRM lo que pasa en Cal.com. Los errores de base de datos se propagan para que Cal.com reintente. */
export async function handleCalEvent(admin: any, event: string, p: any): Promise<CalResult> {
  const booked = event === 'BOOKING_CREATED' || event === 'BOOKING_RESCHEDULED';
  const cancelled = event === 'BOOKING_CANCELLED' || event === 'BOOKING_REJECTED';
  const noShow = event === 'BOOKING_NO_SHOW_UPDATED';
  if (!booked && !cancelled && !noShow) return { handled: false, reason: 'evento ignorado' };
  const uid = String(p?.uid ?? p?.bookingUid ?? '');
  if (!uid) return { handled: false, reason: 'sin identificador de cita' };
  const lead = await findLead(admin, p, uid);
  if (!lead) return { handled: false, reason: 'ningún lead coincide' };
  const done = { handled: true, leadId: lead.id as string };
  const name = lead.full_name as string;

  if (booked) {
    const start = new Date(p.startTime);
    if (Number.isNaN(start.getTime())) return { handled: false, reason: 'sin fecha' };
    // aviso repetido (o creación que llega tarde, después de cancelar)
    if (lead.cal_booking_uid === uid && (!lead.scheduled_at || new Date(lead.scheduled_at).getTime() === start.getTime())) return { handled: false, reason: 'ya registrada', leadId: lead.id };
    const link = [p.metadata?.videoCallUrl, p.videoCallData?.url, p.location].find((x) => typeof x === 'string' && /^https:\/\//i.test(x)) ?? null;
    must(await admin.from('leads').update({
      scheduled_at: start.toISOString(), zoom_link: link, cal_booking_uid: uid, followup_step: 3,
      ...(MOVABLE.includes(lead.stage) ? { stage: 'Cita Agendada' } : {}),
    }).eq('id', lead.id));
    await admin.from('ai_outbox').update({ status: 'rejected' }).eq('lead_id', lead.id).eq('status', 'pending');
    await note(admin, lead.id, `Cita ${event === 'BOOKING_RESCHEDULED' ? 'reprogramada' : 'agendada'} en Cal.com para ${fmtDate(start.toISOString())} ET.`);
    await replaceTask(admin, lead, start.getTime() > Date.now() ? { title: `Cita con ${name}: ${fmtDate(start.toISOString())} ET`, due: new Date(Math.max(Date.now(), start.getTime() - 3600e3)) } : null);
    return done;
  }

  if (lead.cal_booking_uid !== uid) return { handled: false, reason: 'no es la cita vigente', leadId: lead.id };

  if (cancelled) {
    if (!lead.scheduled_at) return { handled: false, reason: 'ya cancelada', leadId: lead.id };
    const stage = lead.score_label === 'premium' || lead.score_label === 'standard' ? 'Calificado por IA' : 'Nuevo';
    must(await admin.from('leads').update({ scheduled_at: null, zoom_link: null, ...(lead.stage === 'Cita Agendada' ? { stage } : {}) }).eq('id', lead.id));
    await note(admin, lead.id, `Cita cancelada en Cal.com${p.cancellationReason ? `: ${String(p.cancellationReason).slice(0, 300)}` : '.'}`);
    await replaceTask(admin, lead, { title: `Reagendar con ${name} (canceló la cita)`, due: new Date(Date.now() + 3600e3) });
    return done;
  }

  const missed = (Array.isArray(p.attendees) ? p.attendees : []).some((a: any) => a?.noShow === true);
  const next = missed && lead.stage === 'Cita Agendada' ? 'No Show' : !missed && lead.stage === 'No Show' ? 'Cita Agendada' : null;
  if (!next) return { handled: false, reason: 'sin cambios', leadId: lead.id };
  must(await admin.from('leads').update({ stage: next }).eq('id', lead.id));
  await note(admin, lead.id, missed ? 'Marcado como No Show en Cal.com.' : 'Se quitó la marca de No Show en Cal.com.');
  await replaceTask(admin, lead, missed ? { title: `Recuperar a ${name} (no asistió)`, due: new Date(Date.now() + 3600e3) } : null);
  return done;
}
