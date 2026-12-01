import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import type { AgencySettings } from './settings';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
export const unsubscribeUrl = (token: string) => `${appUrl()}/api/unsubscribe?token=${token}`;

/** Copia para el historial: los agentes la ven, así que se quitan los parámetros con el correo del lead o su token de baja. */
export const forHistory = (t: string) => t.replace(/\?\S*(?:email|token)=\S*/gi, '');

/** Pie legal CAN-SPAM: LLC + dirección + descargo + baja. Se agrega a TODO correo automatizado. */
export function legalFooter(s: AgencySettings, token: string, language: 'en' | 'es' = 'es') {
  const url = unsubscribeUrl(token);
  const en = language === 'en';
  const disclaimer = en
    ? `${s.llc_name} operates as an independent insurance distribution organization under an FMO; we are not the insurance carrier or one of its affiliates. All products are subject to underwriting approval and to the terms of the policy.`
    : `${s.llc_name} opera como una sub-estructura independiente de distribución de seguros bajo la estructura de una FMO; no somos la aseguradora ni una de sus afiliadas. Todo producto está sujeto a aprobación (underwriting) y a los términos de la póliza.`;
  return {
    text: `\n\n--\n${s.llc_name}\n${s.business_address}\n${disclaimer}\n${en ? 'Unsubscribe' : 'Dejar de recibir correos'}: ${url}`,
    html: `<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"/><p style="font-size:12px;color:#666;line-height:1.5">${esc(s.llc_name)}<br/>${esc(s.business_address)}<br/>${esc(disclaimer)}<br/><a href="${url}">${en ? 'Unsubscribe' : 'Unsubscribe / Dejar de recibir correos'}</a></p>`,
  };
}

export async function sendLeadEmail(a: {
  leadId: string; to: string; subject: string; body: string; token: string; settings: AgencySettings;
  cta?: { url: string; label: string }; replyTo?: string | null;
  language?: 'en' | 'es';
}): Promise<{ sent: boolean; reason?: string; resendId?: string; fullText: string }> {
  const sb = supabaseAdmin();
  // Bloqueo instantáneo: nada automatizado sale si el lead se dio de baja.
  const { data: lead } = await sb.from('leads').select('unsubscribed').eq('id', a.leadId).single();
  if (!lead || (lead as any).unsubscribed) return { sent: false, reason: 'unsubscribed', fullText: '' };

  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const f = legalFooter(a.settings, a.token, a.language);
  const ctaText = a.cta ? `\n\n${a.cta.label}: ${a.cta.url}` : '';
  const ctaHtml = a.cta
    ? `<p style="margin:24px 0"><a href="${esc(a.cta.url)}" style="display:inline-block;background:#C9A86A;color:#09090B;padding:14px 22px;text-decoration:none;font-weight:800;letter-spacing:.04em">${esc(a.cta.label)}</a></p>`
    : '';
  const text = a.body + ctaText + f.text; // lo que recibe el lead
  const fullText = forHistory(text);      // lo que se guarda en el CRM
  if (!key || !from) return { sent: false, reason: 'resend_not_configured', fullText };

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#111">${a.body
    .split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br/>')}</p>`).join('')}${ctaHtml}${f.html}</div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from, to: [a.to], subject: a.subject, html, text,
      reply_to: a.replyTo || a.settings.ceo_email || undefined,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl(a.token)}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  });
  if (!res.ok) return { sent: false, reason: `resend_${res.status}`, fullText };
  const j = await res.json().catch(() => ({}));
  return { sent: true, resendId: j.id, fullText };
}

/** Envío genérico por Resend (correos transaccionales con adjuntos). */
export async function sendRaw(a: {
  to: string | string[]; subject: string; text: string; html?: string;
  attachments?: { filename: string; content: string }[]; replyTo?: string | null; cc?: string[];
}): Promise<{ ok: boolean; id?: string; status?: number }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!key || !from) return { ok: false, status: 0 };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from, to: Array.isArray(a.to) ? a.to : [a.to], subject: a.subject, text: a.text, html: a.html,
      attachments: a.attachments, reply_to: a.replyTo || undefined, cc: a.cc?.length ? a.cc : undefined,
    }),
  });
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, id: j.id, status: res.status };
}
