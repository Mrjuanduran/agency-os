import { after, NextResponse } from 'next/server';
import { isIP } from 'node:net';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAgencySettings } from '@/lib/settings';
import { containsSensitive } from '@/lib/pii';
import { draftFirstEmail } from '@/lib/ai';
import { sendLeadEmail } from '@/lib/email';
import { BUDGETS } from '@/lib/funnel';
import { buildBookingUrl } from '@/lib/booking';
import {
  BUDGET_EN, WEB_CONSENT_VERSION, WEB_EMAIL_CONSENT, WEB_PRIORITIES, WEB_SMS_CONSENT, WEB_STATUSES,
  type Kind, type Lang,
} from '@/lib/web-form';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Dominios que pueden enviar leads. Para añadir otros: variable WEB_ALLOWED_ORIGINS (separados por coma).
const ORIGINS = ['https://duran-capital.com', 'https://www.duran-capital.com'];
const allowed = (origin: string) =>
  ORIGINS.includes(origin) ||
  (process.env.WEB_ALLOWED_ORIGINS ?? '').split(',').map((o: string) => o.trim().replace(/\/$/, '')).includes(origin);

const cors = (origin: string): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function clientIp(req: Request): string | null {
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = xff || req.headers.get('x-real-ip')?.trim() || '';
  return isIP(ip) ? ip : null;
}

/** La página la llama al abrir el formulario para "despertar" el servidor. */
export function GET() {
  return new Response(null, { status: 204 });
}

export function OPTIONS(req: Request) {
  const origin = req.headers.get('origin') ?? '';
  if (!allowed(origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: cors(origin) });
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin') ?? '';
  if (!allowed(origin)) return NextResponse.json({ ok: false, error: 'Origin not allowed.' }, { status: 403 });
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: cors(origin) });

  let b: any;
  try { b = await req.json(); } catch { return reply({ ok: false, error: 'Invalid request.' }, 400); }
  if (!b || typeof b !== 'object') return reply({ ok: false, error: 'Invalid request.' }, 400);

  const lang: Lang = b.language === 'es' ? 'es' : 'en';
  const fail = (en: string, es: string, status = 400) => reply({ ok: false, error: lang === 'es' ? es : en }, status);

  if (b.website) return reply({ ok: true }); // honeypot anti-bots

  if (containsSensitive(b)) {
    return fail(
      'Please remove any Social Security or card numbers. We do not collect them here.',
      'Quita cualquier número de Seguro Social o de tarjeta. Aquí no los pedimos.',
    );
  }

  const kind: Kind | null = b.kind === 'client' || b.kind === 'team' ? b.kind : null;
  if (!kind) return fail('Invalid request.', 'Solicitud inválida.');
  if (b.consent_version !== WEB_CONSENT_VERSION) {
    return fail('This page was updated. Reload it and try again.', 'La página se actualizó. Recárgala e inténtalo de nuevo.', 409);
  }

  const full_name = str(b.full_name, 120);
  const email = str(b.email, 200).toLowerCase();
  const phone = str(b.phone, 40);
  if (!full_name || !EMAIL_RE.test(email) || phone.replace(/\D/g, '').length < 7) {
    return fail('Enter your name, a valid email and phone number.', 'Escribe tu nombre, un correo y un teléfono válidos.');
  }
  if (b.email_consent !== true) return fail('Please accept emails to continue.', 'Debes aceptar recibir correos para continuar.');
  const sms = b.sms_consent === true;

  // Datos según el tipo de solicitud
  let state = '';
  let age = '';
  let monthly_budget = '';
  let note: string;
  let emailPriority: string | null = null;
  let emailBudgetLabel: string | null = null;
  let emailBudget: number | null = null;
  let is_licensed = false;
  const qualification: Record<string, string> = {
    source: 'duran-capital.com', language: lang, consent_version: WEB_CONSENT_VERSION,
  };

  if (kind === 'client') {
    const priority = WEB_PRIORITIES.find((p) => p.value === b.priority);
    const budget = BUDGETS.find((x) => x.value === b.budget_range);
    state = str(b.state, 2).toUpperCase();
    const ageNum = Number(b.age);
    if (!priority) return fail('Select your main priority.', 'Selecciona tu prioridad principal.');
    if (!budget) return fail('Select a monthly budget.', 'Selecciona un presupuesto mensual.');
    if (!/^[A-Z]{2}$/.test(state)) return fail('Enter your state with 2 letters (e.g. IL).', 'Escribe tu estado con 2 letras (ej. IL).');
    if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 85) return fail('Enter an age between 18 and 85.', 'Indica una edad entre 18 y 85.');
    age = String(ageNum);
    monthly_budget = budget.amount === null ? '' : String(budget.amount);
    Object.assign(qualification, {
      priority: priority.value, priority_label: priority.es, budget_range: budget.value, budget_label: budget.label,
    });
    emailPriority = priority[lang];
    emailBudgetLabel = lang === 'es' ? budget.label : BUDGET_EN[budget.value];
    emailBudget = budget.amount;
    note = `Interés declarado: ${priority.es}. Presupuesto mensual declarado: ${budget.label}.`;
  } else {
    const status = WEB_STATUSES.find((s) => s.value === b.status);
    const why = str(b.why, 800);
    if (!status) return fail('Select your current status.', 'Selecciona tu situación actual.');
    if (!why) return fail('Tell us why you want in.', 'Cuéntanos por qué quieres entrar.');
    is_licensed = status.value === 'Licensed Life Agent';
    Object.assign(qualification, { status: status.value, priority_label: status.es, why });
    note = `Situación actual: ${status.es}. Motivo: ${why}`;
  }

  const lead_type = kind === 'client' ? 'client' : 'recruitment';
  const sb = supabaseAdmin();
  const { data: cap, error } = await sb.rpc('capture_lead', {
    p: {
      funnel_id: null, lead_type, full_name, email, phone, state, age, monthly_budget,
      qualification_data: qualification, is_licensed,
      email_consent_checked: true, phone_consent_checked: sms,
      ip_address: clientIp(req), user_agent: req.headers.get('user-agent')?.slice(0, 400) ?? null,
      exact_consent_text_shown: `[EMAIL] ${WEB_EMAIL_CONSENT[lang]}\n[PHONE/SMS] ${WEB_SMS_CONSENT[kind][lang]}`,
      consent_version: WEB_CONSENT_VERSION,
    },
  });
  if (error || !cap) {
    console.error('capture_lead (web) error', error);
    return fail('We could not save your request. Please try again.', 'No pudimos guardar tu solicitud. Inténtalo de nuevo.', 500);
  }
  const { lead_id, unsubscribe_token } = cap as { lead_id: string; unsubscribe_token: string };

  const settings = await getAgencySettings();
  const bookingUrl = buildBookingUrl(settings.cal_client_event_slug, { name: full_name, email });
  // El agendamiento configurado es para clientes: no se ofrece a candidatos.
  const booking = kind === 'client' ? bookingUrl : null;

  // El lead ya está guardado: el correo y las notas se procesan después de responder.
  after(async () => {
    try {
      await sb.from('messages').insert({
        lead_id, channel: 'note', sender_type: 'system',
        body: `Lead desde duran-capital.com (${lang === 'es' ? 'español' : 'inglés'}). ${note} Llamadas y mensajes de texto: ${sms ? 'autorizados' : 'no autorizados'}.`,
      });
      const draft = await draftFirstEmail(
        {
          full_name, lead_type, language: lang, state: state || null, monthly_budget: emailBudget,
          priority_label: emailPriority, budget_label: emailBudgetLabel, agenda_button: !!booking,
        },
        settings,
      );
      const sent = await sendLeadEmail({
        leadId: lead_id, to: email, subject: draft.subject, body: draft.body, token: unsubscribe_token, settings,
        language: lang,
        cta: booking ? { url: booking, label: lang === 'es' ? 'Agendar mi llamada o Zoom' : 'Book my call or Zoom' } : undefined,
      });
      await sb.from('messages').insert(
        sent.sent
          ? { lead_id, channel: 'email', sender_type: draft.ai ? 'ai' : 'system', subject: draft.subject, body: sent.fullText, resend_message_id: sent.resendId ?? null }
          : { lead_id, channel: 'note', sender_type: 'system', body: `Correo inicial NO enviado (${sent.reason}).` },
      );
    } catch (e) {
      console.error('web lead follow-up error', e);
    }
  });

  return reply({ ok: true, booking_url: booking });
}
