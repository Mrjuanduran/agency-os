'use server';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { containsSensitive } from '@/lib/pii';
import { BUDGETS, PRIORITIES } from '@/lib/funnel';
import { mergeRules, normEmail, normPhone, scoreLead } from '@/lib/scoring';
import { hasMx } from '@/lib/emailcheck';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MANUAL_VERSION = 'manual-v1';

export type NewLeadState = { error: string; dupHref?: string } | null;

/** Alta manual de un lead. El consentimiento queda registrado como declarado por quien lo crea. */
export async function createLead(_prev: NewLeadState, f: FormData): Promise<NewLeadState> {
  const { profile } = await requireRole(['ceo', 'agent']);
  const isCeo = profile.role === 'ceo';
  const t = (k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max);
  const full_name = t('full_name', 120), email = t('email', 200).toLowerCase(), phone = t('phone', 40);
  const state = t('state', 2).toUpperCase(), ageText = t('age', 3), origin = t('origin', 200), note = t('note', 800);
  const lead_type = t('lead_type', 20) === 'recruitment' ? 'recruitment' : 'client';
  const language = t('language', 2) === 'en' ? 'en' : 'es';
  const emailConsent = f.get('email_consent') === 'on', phoneConsent = f.get('phone_consent') === 'on';
  const autoFollow = emailConsent && f.get('auto_follow') === 'on';
  const priority = PRIORITIES.find((p) => p.value === t('priority', 60));
  const budget = BUDGETS.find((b) => b.value === t('budget_range', 20));

  if (!full_name || !EMAIL_RE.test(email)) return { error: 'Escribe el nombre y un correo válido.' };
  if (phone && phone.replace(/\D/g, '').length < 7) return { error: 'El teléfono está incompleto.' };
  if (phoneConsent && !phone) return { error: 'Indica el teléfono para marcar que autorizó llamadas.' };
  if (state && !/^[A-Z]{2}$/.test(state)) return { error: 'El estado va con 2 letras (ej. IL).' };
  const age = ageText ? Number(ageText) : null;
  if (age !== null && (!Number.isInteger(age) || age < 18 || age > 90)) return { error: 'La edad debe estar entre 18 y 90.' };
  if (!origin) return { error: 'Indica de dónde salió este contacto y, si autorizó correos o llamadas, cómo lo hizo.' };
  if (containsSensitive(`${full_name} ${origin} ${note}`)) return { error: 'Parece un SSN o una tarjeta. No lo guardes aquí.' };

  const admin = supabaseAdmin();
  let agentId: string | null = null;
  if (isCeo) {
    const chosen = t('agentId', 40);
    if (UUID.test(chosen)) agentId = chosen;
  } else {
    const { data: me } = await admin.from('agents').select('id').eq('profile_id', profile.id).maybeSingle();
    if (!me) return { error: 'Tu usuario no tiene ficha de agente. Pide ayuda al CEO.' };
    agentId = me.id;
  }

  const email_norm = normEmail(email), phone_norm = normPhone(phone);
  const findDup = async (column: 'email_norm' | 'phone_norm', value: string) => {
    const { data } = await admin.from('leads').select('id,assigned_agent_id').eq(column, value).eq('lead_type', lead_type).order('created_at').limit(1);
    return (data?.[0] ?? null) as { id: string; assigned_agent_id: string | null } | null;
  };
  const dup = (await findDup('email_norm', email_norm)) ?? (phone_norm ? await findDup('phone_norm', phone_norm) : null);
  if (dup) {
    const base = isCeo ? '/ceo/crm' : '/agent/leads';
    const visible = isCeo || dup.assigned_agent_id === agentId;
    return { error: visible ? 'Ya existe un lead con ese correo o teléfono.' : 'Ese correo o teléfono ya está en el CRM. Pide al CEO que lo revise.', dupHref: visible ? `${base}/${dup.id}` : undefined };
  }

  const { data: st } = await admin.from('agency_settings').select('scoring_rules').eq('id', 1).maybeSingle();
  const sc = scoreLead({ budget_range: budget?.value, phone, call_consent: phoneConsent, email, full_name, age, mx: await hasMx(email.split('@')[1] ?? '') }, mergeRules(st?.scoring_rules));
  const { data: cap, error } = await admin.rpc('capture_lead', {
    p: {
      funnel_id: null, lead_type, full_name, email, phone, state, age: age === null ? '' : String(age),
      monthly_budget: budget?.amount == null ? '' : String(budget.amount), is_licensed: false,
      email_consent_checked: emailConsent, phone_consent_checked: phoneConsent, ip_address: null, user_agent: null,
      exact_consent_text_shown: `Registro manual por ${profile.full_name} (no es un formulario firmado por la persona). Origen y autorización declarados: ${origin}`,
      consent_version: MANUAL_VERSION,
      qualification_data: {
        source: 'manual', language, consent_version: MANUAL_VERSION,
        ...(priority ? { priority: priority.value, priority_label: priority.label } : {}),
        ...(budget ? { budget_range: budget.value, budget_label: budget.label } : {}),
      },
      score: sc.score, score_label: sc.label, score_breakdown: sc.breakdown, premium: sc.label === 'premium',
      email_norm, phone_norm: phone_norm ?? '', dup_of: '', dup_agent: agentId ?? '', // dup_agent fija el agente sin gastar la rotación
    },
  });
  if (error || !cap) { console.error('capture_lead (manual) error', error); return { error: 'No se pudo guardar el lead.' }; }
  const { lead_id } = cap as { lead_id: string };

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {};
  if (!autoFollow) patch.followup_step = 3;                        // sin correos automáticos
  if (!isCeo) Object.assign(patch, { alerted_at: now, escalated_at: now }); // no avisarte de un lead que acabas de crear
  if (Object.keys(patch).length) await admin.from('leads').update(patch).eq('id', lead_id);
  await admin.from('messages').insert({ lead_id, channel: 'note', sender_type: 'system', body: `Creado a mano por ${profile.full_name}. Origen: ${origin}${note ? `\nNota: ${note}` : ''}` });
  redirect(`${isCeo ? '/ceo/crm' : '/agent/leads'}/${lead_id}?ok=${encodeURIComponent('Lead creado.')}`);
}
