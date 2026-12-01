import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { sendLeadEmail, sendRaw, esc, appUrl } from './email';
import { buildBookingUrl } from './booking';
import { draftBriefing, draftFollowup } from './ai';
import { etMidnightIso } from './kpi';
import { fmtDate } from './crm';
import { hasLicense, u2 } from './onboarding';

const HOURS = [24, 72, 168]; // seguimientos a las 24 h, día 3 y día 7 desde que entró el lead
const OPEN_STAGES = ['Nuevo', 'Calificado por IA', 'Cita Agendada', 'No Show', 'Aplicación Enviada'];
const MAX_AI_PER_TICK = 6;
const FOLLOW_STAGES = ['Nuevo', 'Calificado por IA'];
// Una persona ya está atendiendo al lead: respondió, o alguien del equipo le escribió
const HUMAN_CONTACT = 'sender_type.eq.lead,and(sender_type.eq.agent,channel.eq.email)';

export function etNow(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(d);
  const wd = parts.find((p) => p.type === 'weekday')!.value;
  const hour = Number(parts.find((p) => p.type === 'hour')!.value);
  const dow = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>)[wd];
  return { dow, hour, date: d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) };
}
const daysTo = (exp?: string | null) => (exp ? Math.ceil((new Date(exp + 'T12:00:00Z').getTime() - Date.now()) / 86400000) : null);
const html = (body: string, link?: { url: string; label: string }) =>
  `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#111">${body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br/>')}</p>`).join('')}${link ? `<p><a href="${esc(link.url)}" style="display:inline-block;background:#059669;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${esc(link.label)}</a></p>` : ''}</div>`;
const sig = (s: any) => `\n\n${s.llc_name}\n${s.business_address}`;

async function sentToday(admin: any) {
  const { count } = await admin.from('ai_outbox').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', etMidnightIso(etNow().date));
  return count ?? 0;
}

/** Envía un correo de seguimiento a un lead (auto o aprobado por una persona) y deja todo registrado. */
export async function deliverOutbox(admin: any, s: any, item: { id?: string | null; lead_id: string; to_email: string; subject: string; body: string; meta: any }, decidedBy: string | null) {
  const { data: lead } = await admin.from('leads').select('unsubscribe_token,followup_step,stage').eq('id', item.lead_id).maybeSingle();
  const done = async (status: string, extra: Record<string, unknown> = {}) => {
    const row = { status, decided_by: decidedBy, ...extra };
    if (item.id) await admin.from('ai_outbox').update({ ...row, subject: item.subject, body: item.body }).eq('id', item.id);
    else await admin.from('ai_outbox').insert({ kind: 'followup', lead_id: item.lead_id, to_email: item.to_email, subject: item.subject, body: item.body, meta: item.meta, ...row });
  };
  if (!lead) { await done('failed'); return { sent: false, reason: 'lead no encontrado' }; }
  // Un borrador pudo quedar pendiente mientras el lead respondía o avanzaba de etapa
  const { count: contacted, error: contactError } = await admin.from('messages').select('id', { count: 'exact', head: true }).eq('lead_id', item.lead_id).or(HUMAN_CONTACT);
  if (contactError) return { sent: false, reason: 'no se pudo revisar el historial' };
  if (contacted || !FOLLOW_STAGES.includes(lead.stage)) {
    const reason = contacted ? 'ya hubo contacto con el lead' : 'el lead cambió de etapa';
    await done('rejected', { meta: { ...item.meta, reason } });
    return { sent: false, reason };
  }
  const language: 'en' | 'es' = item.meta?.language === 'en' ? 'en' : 'es';
  const r = await sendLeadEmail({
    leadId: item.lead_id, to: item.to_email, subject: item.subject, body: item.body, token: lead.unsubscribe_token, settings: s, language,
    cta: item.meta?.booking_url ? { url: item.meta.booking_url, label: language === 'en' ? 'Book my call or Zoom' : 'Agendar mi llamada o Zoom' } : undefined,
  });
  if (!r.sent) { await done(r.reason === 'unsubscribed' ? 'rejected' : 'failed', { meta: { ...item.meta, reason: r.reason } }); return { sent: false, reason: r.reason }; }
  await admin.from('messages').insert({ lead_id: item.lead_id, channel: 'email', sender_type: 'ai', subject: item.subject, body: r.fullText, resend_message_id: r.resendId ?? null });
  await admin.from('leads').update({ followup_step: Number(item.meta?.step ?? lead.followup_step) + 1, last_followup_at: new Date().toISOString() }).eq('id', item.lead_id);
  await done('sent', { sent_at: new Date().toISOString(), resend_id: r.resendId ?? null });
  return { sent: true };
}

/** Leads con contacto registrado: respondieron, o alguien del equipo les escribió o dejó una nota. */
async function contactedIds(admin: any, ids: string[]) {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from('messages').select('lead_id').in('lead_id', ids.slice(i, i + 100)).in('sender_type', ['lead', 'agent']).limit(1000);
    if (error) throw new Error(error.message);
    for (const m of data ?? []) found.add(m.lead_id);
  }
  return found;
}

/* ------------------------- Recordatorios de tareas ------------------------- */
async function jobReminders(admin: any, s: any) {
  const out = { sent: 0, failed: 0 };
  const { data: due, error } = await admin.from('lead_tasks').select('id,title,due_at,lead_id,assigned_to,leads(full_name)')
    .is('done_at', null).is('reminded_at', null).lte('due_at', new Date().toISOString()).order('due_at').limit(30);
  if (error) throw new Error(error.message);
  if (!due?.length) return out;
  const { data: people } = await admin.from('profiles').select('id,email,role').in('id', [...new Set(due.map((t: any) => t.assigned_to))]);
  for (const t of due) {
    const who = (people ?? []).find((p: any) => p.id === t.assigned_to);
    if (!who?.email) continue;
    // se marca antes de enviar para que dos ejecuciones simultáneas no manden el aviso dos veces
    const { data: claimed } = await admin.from('lead_tasks').update({ reminded_at: new Date().toISOString() }).eq('id', t.id).is('reminded_at', null).select('id');
    if (!claimed?.length) continue;
    const area = who.role === 'ceo' ? '/ceo' : '/agent';
    const url = `${appUrl()}${t.lead_id ? `${area}${who.role === 'ceo' ? '/crm' : '/leads'}/${t.lead_id}` : `${area}/tasks`}`;
    const body = `Recordatorio: ${t.title}\n\nPara: ${fmtDate(t.due_at)} ET${t.leads?.full_name ? `\nLead: ${t.leads.full_name}` : ''}${sig(s)}`;
    const r = await sendRaw({ to: who.email, subject: `Recordatorio: ${t.title}`.slice(0, 150), text: `${body}\n\nAbrir: ${url}`, html: html(body, { url, label: 'Abrir' }) });
    if (r.ok) out.sent++;
    else { out.failed++; await admin.from('lead_tasks').update({ reminded_at: null }).eq('id', t.id); }
  }
  return out;
}

/* ------------------------ Velocidad de contacto ------------------------ */
async function jobSpeed(admin: any, s: any) {
  const out = { agentAlerts: 0, unassigned: 0, escalations: 0 };
  const since = new Date(Date.now() - 48 * 3600e3).toISOString();
  const { data: fresh } = await admin.from('leads')
    .select('id,full_name,phone,lead_type,assigned_agent_id,qualification_data,agents(profiles(full_name,email))')
    .gte('created_at', since).is('alerted_at', null).limit(30);
  for (const l of fresh ?? []) {
    const q = l.qualification_data ?? {};
    const agentEmail = l.agents?.profiles?.email as string | undefined;
    const lines = `Nombre: ${l.full_name}\nTipo: ${l.lead_type === 'client' ? 'Cliente IUL / LB' : 'Reclutamiento'}\nInterés: ${q.priority_label ?? '—'}\nPresupuesto: ${q.budget_label ?? '—'}\nContacto: abre el lead en el CRM (los datos de contacto no se envían por correo)`;
    if (l.assigned_agent_id && agentEmail) {
      const url = `${appUrl()}/agent/leads/${l.id}`;
      const body = `Tienes un lead nuevo asignado. Contáctalo cuanto antes.\n\n${lines}${sig(s)}`;
      const r = await sendRaw({ to: agentEmail, subject: `Nuevo lead asignado: ${l.full_name}`, text: `${body}\n\nAbrir en el CRM: ${url}`, html: html(body, { url, label: 'Abrir en el CRM' }), replyTo: s.ceo_email });
      if (r.ok) { await admin.from('leads').update({ alerted_at: new Date().toISOString() }).eq('id', l.id); out.agentAlerts++; }
    } else if (s.ceo_email) {
      const url = `${appUrl()}/ceo/crm/${l.id}`;
      const why = l.assigned_agent_id ? 'Su agente asignado no tiene usuario con correo.' : 'No hay agente asignado.';
      const body = `Lead sin asignar. ${why}\n\n${lines}${sig(s)}`;
      const r = await sendRaw({ to: s.ceo_email, subject: `Lead sin asignar: ${l.full_name}`, text: `${body}\n\nAbrir: ${url}`, html: html(body, { url, label: 'Abrir lead' }) });
      if (r.ok) { const now = new Date().toISOString(); await admin.from('leads').update({ alerted_at: now, escalated_at: now }).eq('id', l.id); out.unassigned++; }
    }
  }
  if (s.ceo_email) { // escalamiento: asignado pero sin contactar después de 30 minutos
    const cutoff = new Date(Date.now() - 30 * 60e3).toISOString();
    const { data: slow } = await admin.from('leads').select('id,full_name,assigned_agent_id').in('stage', FOLLOW_STAGES)
      .not('assigned_agent_id', 'is', null).is('escalated_at', null).lt('alerted_at', cutoff).limit(20);
    const contacted = await contactedIds(admin, (slow ?? []).map((l: any) => l.id));
    for (const l of slow ?? []) {
      if (contacted.has(l.id)) { await admin.from('leads').update({ escalated_at: new Date().toISOString() }).eq('id', l.id); continue; }
      const url = `${appUrl()}/ceo/crm/${l.id}`;
      const body = `Han pasado más de 30 minutos desde que se asignó el lead ${l.full_name} y no hay ningún contacto registrado (correo o nota).${sig(s)}`;
      const r = await sendRaw({ to: s.ceo_email, subject: `Sin contactar: ${l.full_name}`, text: `${body}\n\nAbrir: ${url}`, html: html(body, { url, label: 'Abrir lead' }) });
      if (r.ok) { await admin.from('leads').update({ escalated_at: new Date().toISOString() }).eq('id', l.id); out.escalations++; }
    }
  }
  return out;
}

/* ------------------- Seguimiento de leads (clientes y reclutas) ------------------- */
async function jobFollowups(admin: any, s: any) {
  let remaining = Number(s.daily_email_limit) - (await sentToday(admin));
  const out = { drafted: 0, sent: 0, queued: 0, stopped: 0, limit_reached: remaining <= 0 };
  if (remaining <= 0) return out;
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const dayAgo = new Date(Date.now() - 24 * 3600e3).toISOString();
  const [leadsRes, blockedRes, humanRes] = await Promise.all([
    admin.from('leads').select('id,full_name,email,lead_type,is_licensed,qualification_data,followup_step,last_followup_at,created_at')
      .eq('unsubscribed', false).eq('email_consent', true).in('stage', FOLLOW_STAGES)
      .lt('followup_step', 3).gte('created_at', since).order('created_at').limit(500),
    // con un borrador pendiente, o un envío fallido en las últimas 24 h: no se genera otro
    admin.from('ai_outbox').select('lead_id').or(`status.eq.pending,and(status.eq.failed,created_at.gte.${dayAgo})`).limit(1000),
    admin.from('messages').select('lead_id').or(HUMAN_CONTACT).gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
  ]);
  // Si no se puede revisar el historial, no se envía nada
  const failed = leadsRes.error ?? blockedRes.error ?? humanRes.error;
  if (failed) throw new Error(failed.message);
  const blocked = new Set((blockedRes.data ?? []).map((x: any) => x.lead_id));
  const human = new Set((humanRes.data ?? []).map((x: any) => x.lead_id));
  for (const l of leadsRes.data ?? []) {
    if (human.has(l.id)) { await admin.from('leads').update({ followup_step: 3 }).eq('id', l.id); out.stopped++; continue; }
    if (out.drafted >= MAX_AI_PER_TICK || remaining <= 0) continue;
    if (blocked.has(l.id)) continue;
    const step = l.followup_step as number;
    if (Date.now() < new Date(l.created_at).getTime() + HOURS[step] * 3600e3) continue;
    if (l.last_followup_at && Date.now() - new Date(l.last_followup_at).getTime() < 20 * 3600e3) continue;
    const bookingUrl = buildBookingUrl(l.lead_type === 'recruitment' ? s.cal_recruit_event_slug : s.cal_client_event_slug, { name: l.full_name, email: l.email, leadId: l.id });
    const q = l.qualification_data ?? {};
    const language: 'en' | 'es' = q.language === 'en' ? 'en' : 'es';
    // En los leads de la página, "priority" guarda el texto en inglés y "priority_label" el texto en español
    const priority_label: string | null = language === 'en' ? q.priority ?? null : q.priority_label ?? null;
    const draft = await draftFollowup({ full_name: l.full_name, lead_type: l.lead_type, step, language, priority_label, is_licensed: !!l.is_licensed, agenda_button: !!bookingUrl }, s);
    out.drafted++;
    const item = { lead_id: l.id, to_email: l.email, subject: draft.subject, body: draft.body, meta: { step, ai: draft.ai, booking_url: bookingUrl, language } };
    if (s.ai_mode === 'auto') {
      const r = await deliverOutbox(admin, s, { ...item, id: null }, null);
      if (r.sent) { out.sent++; remaining--; }
    } else {
      await admin.from('ai_outbox').insert({ kind: 'followup', ...item, status: 'pending' });
      out.queued++;
    }
  }
  return out;
}

/* ------------------- Seguimiento de candidatos (con y sin licencia) ------------------- */
function nextStep(c: any, s: any): { subject: string; line: string } | null {
  const p = c.step_progress ?? {};
  const lic = hasLicense(c);
  const exp = daysTo(c.license_expiration);
  if (lic && p.license_uploaded && exp !== null && exp < 60)
    return { subject: 'Tu licencia está por vencer', line: `Tu licencia ${exp < 0 ? 'ya venció' : `vence en ${exp} días`}. Renuévala con nuestro partner de Continuing Education${s.ce_partner_url ? `: ${s.ce_partner_url}` : '.'}` };
  if (!lic) {
    if (!p.course_started) return { subject: 'Da el primer paso: tu curso Pre-Licensing', line: `Inicia tu curso Pre-Licensing${s.pre_licensing_url ? `: ${s.pre_licensing_url}` : '.'}` };
    if (!u2(p)) return { subject: 'Sigue avanzando hacia tu licencia', line: 'Sigue con el simulador (necesitas 80% o más), el examen estatal y las huellas. Recuerda las clases en vivo y el Q&A semanal.' };
    return { subject: 'Ya casi: sube tu licencia', line: 'Sube tu licencia y tu NPN para desbloquear la ruta de contracting.' };
  }
  if (!p.license_uploaded) return { subject: 'Sube tu licencia para empezar tu contracting', line: 'Sube tu licencia estatal, tu NPN y la fecha de vencimiento.' };
  if (!p.eo_uploaded) return { subject: 'Falta tu E&O', line: `Adquiere tu E&O con nuestro partner${s.eo_partner_url ? ` (${s.eo_partner_url})` : ''} y sube el certificado (COI).` };
  if (!p.w9_uploaded) return { subject: 'Falta tu W-9', line: 'Sube tu W-9. Lo eliminamos de nuestro almacenamiento cuando se envía a la FMO.' };
  if (!p.agreement_signed) return { subject: 'Falta firmar tu acuerdo', line: 'Lee y firma tu Acuerdo de Contratista Independiente para completar tu expediente.' };
  return null;
}

async function jobCandidates(admin: any, s: any) {
  const out = { nudged: 0 };
  const { data } = await admin.from('candidates')
    .select('id,track,npn,license_expiration,step_progress,nudge_count,last_nudge_at,created_at,profiles(full_name,email)')
    .eq('status', 'in_progress').lt('nudge_count', 6).limit(40);
  for (const c of data ?? []) {
    if (out.nudged >= 10) break;
    if (!c.profiles?.email) continue;
    if (Date.now() - new Date(c.created_at).getTime() < 24 * 3600e3) continue;
    if (c.last_nudge_at && Date.now() - new Date(c.last_nudge_at).getTime() < 72 * 3600e3) continue;
    const step = nextStep(c, s);
    if (!step) continue;
    const url = `${appUrl()}/login`;
    const body = `Hola ${String(c.profiles.full_name).split(' ')[0]},\n\n${step.line}\n\nEntra a tu portal para continuar. Si necesitas ayuda, responde este correo.${sig(s)}`;
    const r = await sendRaw({ to: c.profiles.email, subject: step.subject, text: `${body}\n\nIr a mi portal: ${url}`, html: html(body, { url, label: 'Ir a mi portal' }), replyTo: s.ceo_email });
    if (!r.ok) continue;
    await admin.from('candidates').update({ nudge_count: c.nudge_count + 1, last_nudge_at: new Date().toISOString() }).eq('id', c.id);
    await admin.from('onboarding_events').insert({ candidate_id: c.id, actor_id: null, event: 'nudge_sent', detail: `Recordatorio automático: ${step.subject}` });
    out.nudged++;
  }
  return out;
}

/* ----------------------------- Briefing matutino ----------------------------- */
export async function runBriefing(s: any, force = false) {
  const admin = supabaseAdmin();
  const now = etNow();
  if (!force && s.last_briefing_on === now.date) return { skipped: 'ya enviado hoy' };
  await admin.from('agency_settings').update({ last_briefing_on: now.date }).eq('id', 1);

  const hoursBack = now.dow === 1 ? 72 : 24; // los lunes incluye el fin de semana
  const since = new Date(Date.now() - hoursBack * 3600e3).toISOString();
  const in4h = new Date(Date.now() - 4 * 3600e3).toISOString();
  const d30 = new Date(Date.now() - 29 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const [{ data: newLeads }, { data: openLeads }, { data: pol }, { data: ag }, { data: cands }, { count: pend }] = await Promise.all([
    admin.from('leads').select('lead_type,assigned_agent_id').gte('created_at', since),
    admin.from('leads').select('id,full_name,stage,created_at,assigned_agent_id').in('stage', OPEN_STAGES).limit(500),
    admin.from('policies').select('agent_id,annualized_premium,agent_comp_level,ceo_comp_level,status,issued_at,created_at'),
    admin.from('agents').select('id,license_expiration,profiles(id,full_name,email)').eq('status', 'active'),
    admin.from('candidates').select('status,fmo_dispatched_at,last_nudge_at,created_at,license_expiration,profiles(full_name)'),
    admin.from('ai_outbox').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const P = (pol ?? []).map((p: any) => ({ ...p, ap: Number(p.annualized_premium), al: Number(p.agent_comp_level), cl: Number(p.ceo_comp_level) }));
  const issued30 = P.filter((p: any) => p.status === 'issued' && p.issued_at && p.issued_at >= d30);
  const uw = P.filter((p: any) => p.status === 'underwriting');
  const sum = (a: any[], f: (x: any) => number) => a.reduce((t, x) => t + f(x), 0);
  const expiring: { nombre: string; dias: number }[] = [];
  for (const a of ag ?? []) { const d = daysTo(a.license_expiration); if (d !== null && d < 60) expiring.push({ nombre: a.profiles?.full_name ?? 'Agente', dias: d }); }
  for (const c of cands ?? []) { const d = daysTo(c.license_expiration); if (d !== null && d < 60) expiring.push({ nombre: c.profiles?.full_name ?? 'Candidato', dias: d }); }
  const untouched = (openLeads ?? []).filter((l: any) => FOLLOW_STAGES.includes(l.stage));
  const touched = await contactedIds(admin, untouched.map((l: any) => l.id));
  const facts = {
    fecha: now.date,
    leads_nuevos_clientes: (newLeads ?? []).filter((l: any) => l.lead_type === 'client').length,
    leads_nuevos_reclutamiento: (newLeads ?? []).filter((l: any) => l.lead_type === 'recruitment').length,
    sin_asignar: (openLeads ?? []).filter((l: any) => !l.assigned_agent_id).length,
    sin_contactar_4h: untouched.filter((l: any) => !touched.has(l.id) && l.created_at < in4h).length,
    citas_agendadas: (openLeads ?? []).filter((l: any) => l.stage === 'Cita Agendada').length,
    produccion_30d: Math.round(sum(issued30, (p) => p.ap)),
    overrides_30d: Math.round(sum(issued30.filter((p: any) => p.agent_id), (p) => (p.ap * Math.max(0, p.cl - p.al)) / 100)),
    uw_ap: Math.round(sum(uw, (p) => p.ap)),
    uw_estancadas_7d: uw.filter((p: any) => new Date(p.created_at).getTime() < Date.now() - 7 * 864e5).length,
    licencias_por_vencer: expiring,
    candidatos: {
      listos_para_revision: (cands ?? []).filter((c: any) => c.status === 'ready_for_review').length,
      enviados_sin_activar_5d: (cands ?? []).filter((c: any) => c.status === 'sent_to_fmo' && c.fmo_dispatched_at && new Date(c.fmo_dispatched_at).getTime() < Date.now() - 5 * 864e5).length,
      estancados_3d: (cands ?? []).filter((c: any) => c.status === 'in_progress' && new Date(c.created_at).getTime() < Date.now() - 3 * 864e5).length,
    },
    borradores_ia_pendientes: pend ?? 0,
  };

  const res: Record<string, any> = { ceo: false, agents: 0 };
  const saveBrief = async (audience: string, profileId: string | null, subject: string, body: string, f: any) => {
    let q = admin.from('briefings').delete().eq('on_date', now.date).eq('audience', audience);
    q = profileId ? q.eq('profile_id', profileId) : q.is('profile_id', null);
    await q;
    await admin.from('briefings').insert({ on_date: now.date, audience, profile_id: profileId, subject, body, facts: f });
  };
  const draft = await draftBriefing(facts, s);
  await saveBrief('ceo', null, draft.subject, draft.body, facts);
  if (s.ceo_email) {
    const url = `${appUrl()}/ceo`;
    const r = await sendRaw({ to: s.ceo_email, subject: draft.subject, text: `${draft.body}\n\nAbrir Command Center: ${url}`, html: html(draft.body, { url, label: 'Abrir Command Center' }) });
    res.ceo = r.ok;
  }
  for (const a of ag ?? []) { // briefing individual: solo los leads de cada agente (sin finanzas globales)
    const mine = (openLeads ?? []).filter((l: any) => l.assigned_agent_id === a.id);
    if (!mine.length || !a.profiles?.email) continue;
    const nuevos = mine.filter((l: any) => FOLLOW_STAGES.includes(l.stage) && !touched.has(l.id)).sort((x: any, y: any) => x.created_at.localeCompare(y.created_at));
    const lines = [
      `Hola ${String(a.profiles.full_name).split(' ')[0]}, estas son tus prioridades de hoy:`,
      `• ${nuevos.length} leads nuevos por contactar`, `• ${mine.filter((l: any) => l.stage === 'Cita Agendada').length} citas agendadas`,
      `• ${mine.filter((l: any) => l.stage === 'No Show').length} no-shows por recuperar`, `• ${mine.filter((l: any) => l.stage === 'Aplicación Enviada').length} aplicaciones en curso`,
      nuevos.length ? `\nContacta primero a:\n${nuevos.slice(0, 5).map((l: any) => `- ${l.full_name}`).join('\n')}` : '',
    ].filter(Boolean).join('\n');
    const url = `${appUrl()}/agent`;
    const subject = `Tus prioridades de hoy · ${s.llc_name}`;
    await saveBrief('agent', a.profiles.id, subject, lines, { leads: mine.length });
    const r = await sendRaw({ to: a.profiles.email, subject, text: `${lines}\n\nAbrir mi pipeline: ${url}`, html: html(lines, { url, label: 'Abrir mi pipeline' }) });
    if (r.ok) res.agents++;
  }
  return res;
}

/* --------------------------------- Orquestador --------------------------------- */
export async function runTick(opts: { force?: boolean } = {}) {
  const admin = supabaseAdmin();
  const { data: s } = await admin.from('agency_settings').select('*').eq('id', 1).maybeSingle();
  const sum: Record<string, any> = { at: new Date().toISOString(), forzado: !!opts.force };
  const safe = async (name: string, fn: () => Promise<unknown>) => { try { sum[name] = await fn(); } catch (e) { sum[name] = { error: String((e as Error).message ?? e).slice(0, 160) }; } };
  if (s) await safe('recordatorios', () => jobReminders(admin, s)); // no dependen del motor de IA ni del horario de oficina
  if (!s?.ai_enabled) return { ...sum, skipped: 'motor apagado' };
  const now = etNow();
  const days = String(s.office_days).split(',').map(Number);
  const open = days.includes(now.dow) && now.hour >= s.office_start && now.hour < s.office_end;
  if (!open && !opts.force) return { ...sum, skipped: 'fuera del horario de oficina' };

  await admin.from('agency_settings').update({ last_tick_at: new Date().toISOString() }).eq('id', 1);
  await safe('briefing', () => runBriefing(s));
  await safe('velocidad', () => jobSpeed(admin, s));
  await safe('seguimiento_leads', () => jobFollowups(admin, s));
  await safe('candidatos', () => jobCandidates(admin, s));
  await admin.from('ai_runs').insert({ summary: sum });
  return sum;
}
