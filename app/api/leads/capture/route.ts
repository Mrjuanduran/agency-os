import { NextResponse } from 'next/server';
import { isIP } from 'node:net';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAgencySettings } from '@/lib/settings';
import { containsSensitive } from '@/lib/pii';
import { CONSENT_VERSION, EMAIL_CONSENT_TEXT, PHONE_CONSENT_TEXT } from '@/lib/consent';
import { draftFirstEmail } from '@/lib/ai';
import { sendLeadEmail } from '@/lib/email';
import { BUDGETS, PRIORITIES } from '@/lib/funnel';
import { buildBookingUrl } from '@/lib/booking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function clientIp(req: Request): string | null {
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = xff || req.headers.get('x-real-ip')?.trim() || '';
  return isIP(ip) ? ip : null;
}

export async function POST(req: Request) {
  let b: any;
  try { b = await req.json(); } catch { return bad('Solicitud inválida.'); }
  if (!b || typeof b !== 'object') return bad('Solicitud inválida.');

  if (b.website) return NextResponse.json({ ok: true }); // honeypot anti-bots

  // 1) Bloqueo de SSN / tarjetas en CUALQUIER campo recibido
  if (containsSensitive(b)) {
    return bad('Detectamos un número con formato de SSN o tarjeta. Por tu seguridad no lo envíes aquí: esa información se captura solo en la e-App oficial de la aseguradora.');
  }

  // 2) Validación
  const full_name = str(b.full_name, 120);
  const email = str(b.email, 200).toLowerCase();
  const phone = str(b.phone, 40);
  if (!full_name || !EMAIL_RE.test(email)) return bad('Nombre y correo válidos son obligatorios.');
  if (b.email_consent_checked !== true) return bad('Debes aceptar recibir correos para continuar.');
  const phone_consent = b.phone_consent_checked === true;
  if (phone_consent && !phone) return bad('Indica un teléfono para autorizar llamadas.');
  const priority = PRIORITIES.find((p) => p.value === b.priority);
  const budget = BUDGETS.find((x) => x.value === b.budget_range);
  if (!priority) return bad('Selecciona qué te interesa priorizar.');
  if (!budget) return bad('Selecciona un rango de presupuesto mensual.');
  const ageNum = b.age === undefined || b.age === null || String(b.age).trim() === '' ? null : Number(b.age);
  if (ageNum !== null && (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 90)) return bad('Indica una edad válida (18 años o más).');
  if (b.consent_version !== CONSENT_VERSION) return bad('El texto de consentimiento cambió. Recarga la página e inténtalo de nuevo.');

  const sb = supabaseAdmin();

  // 3) Funnel (define el tipo de lead; el cliente no puede elegirlo)
  let funnel_id: string | null = null;
  let lead_type: 'client' | 'recruitment' = 'client';
  const slug = str(b.funnel_slug, 80);
  if (slug) {
    const { data: f, error: fErr } = await sb.from('funnels').select('id,lead_type').eq('slug', slug).eq('active', true).maybeSingle();
    if (fErr) {
      console.error('funnel lookup error', fErr);
      return bad(`Error de configuración del servidor (base de datos): ${fErr.message ?? 'desconocido'}`, 500);
    }
    if (!f) return bad('Funnel no encontrado.', 404);
    funnel_id = (f as any).id;
    lead_type = (f as any).lead_type;
  }

  // 4) Lead + consent_log inmutable + Round-Robin: UNA transacción (función SQL capture_lead)
  const { data: cap, error } = await sb.rpc('capture_lead', {
    p: {
      funnel_id, lead_type, full_name, email, phone,
      state: str(b.state, 40).toUpperCase(), age: ageNum === null ? '' : String(ageNum),
      monthly_budget: budget.amount === null ? '' : String(budget.amount),
      qualification_data: {
        priority: priority.value, priority_label: priority.label,
        budget_range: budget.value, budget_label: budget.label, consent_version: CONSENT_VERSION,
      },
      is_licensed: b.is_licensed === true,
      email_consent_checked: true, phone_consent_checked: phone_consent,
      ip_address: clientIp(req), user_agent: req.headers.get('user-agent')?.slice(0, 400) ?? null,
      exact_consent_text_shown: `[EMAIL] ${EMAIL_CONSENT_TEXT}\n[PHONE] ${PHONE_CONSENT_TEXT}`,
      consent_version: CONSENT_VERSION,
    },
  });
  if (error || !cap) {
    console.error('capture_lead error', error);
    return bad('No pudimos registrar tu solicitud. Inténtalo de nuevo.', 500);
  }
  const { lead_id, unsubscribe_token, consented_at } = cap as { lead_id: string; unsubscribe_token: string; consented_at?: string };

  // 5) Agenda (Cal.com) + primer correo: Claude con guardrails (o plantilla fija) + botón de agenda + pie legal + Resend
  const settings = await getAgencySettings();
  const bookingUrl = buildBookingUrl(settings.cal_client_event_slug, { name: full_name, email });
  const draft = await draftFirstEmail(
    {
      full_name, lead_type, state: str(b.state, 40) || null, monthly_budget: budget.amount,
      priority_label: priority.label, budget_label: budget.label, agenda_button: !!bookingUrl,
    },
    settings,
  );
  const sent = await sendLeadEmail({
    leadId: lead_id, to: email, subject: draft.subject, body: draft.body, token: unsubscribe_token, settings,
    cta: bookingUrl ? { url: bookingUrl, label: 'Agendar mi llamada o Zoom' } : undefined,
  });

  // 6) Historial en messages
  await sb.from('messages').insert(
    sent.sent
      ? { lead_id, channel: 'email', sender_type: draft.ai ? 'ai' : 'system', subject: draft.subject, body: sent.fullText, resend_message_id: sent.resendId ?? null }
      : { lead_id, channel: 'note', sender_type: 'system', body: `Correo inicial NO enviado (${sent.reason}).` },
  );

  // Nota interna visible para el agente asignado: interés y presupuesto declarados
  await sb.from('messages').insert({
    lead_id, channel: 'note', sender_type: 'system',
    body: `Interés declarado: ${priority.label}. Presupuesto mensual declarado: ${budget.label}. Contacto por llamada o Zoom: ${phone_consent ? 'autorizado' : 'no autorizado (solo correo)'}.`,
  });

  return NextResponse.json({
    ok: true, lead_id, email_sent: sent.sent, booking_url: bookingUrl,
    summary: {
      priority_label: priority.label, phone_consent, consent_version: CONSENT_VERSION,
      consented_at: consented_at ?? new Date().toISOString(),
    },
  });
}
