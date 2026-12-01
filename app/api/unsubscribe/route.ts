import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAgencySettings } from '@/lib/settings';
import { esc } from '@/lib/email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const page = (title: string, msg: string, status: number, llc: string) =>
  new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#09090B;color:#F8F9FA;font-family:Inter,system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px">
<div style="max-width:420px;text-align:center;border-top:3px solid #C9A86A;background:#121216;padding:28px 24px"><p style="margin:0 0 20px;font-weight:900;font-style:italic;font-size:20px">DURAN <span style="color:#C9A86A">CAPITAL</span></p><h1 style="font-size:22px">${esc(title)}</h1><p style="color:#C5C7CD;line-height:1.6">${esc(msg)}</p><p style="font-size:12px;color:#9CA3AF">${esc(llc)}</p></div></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );

async function handle(req: Request) {
  const { llc_name } = await getAgencySettings();
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!UUID.test(token)) return page('Enlace no válido', 'El enlace de baja no es válido o está incompleto.', 400, llc_name);

  const sb = supabaseAdmin();
  const { data } = await sb.from('leads').select('id,unsubscribed').eq('unsubscribe_token', token).maybeSingle();
  if (!data) return page('Enlace no válido', 'No encontramos esta solicitud de baja.', 404, llc_name);
  const lead = data as { id: string; unsubscribed: boolean };

  if (!lead.unsubscribed) {
    await sb.from('leads').update({ unsubscribed: true, unsubscribed_at: new Date().toISOString() }).eq('id', lead.id);
    await sb.from('messages').insert({ lead_id: lead.id, channel: 'note', sender_type: 'system', body: 'El contacto se dio de baja (Unsubscribe).' });
  }
  return page('Baja confirmada · Unsubscribed', 'Listo: no recibirás más correos automatizados de nuestra parte. You will not receive any more automated emails from us.', 200, llc_name);
}

export const GET = handle;
export const POST = handle; // soporta List-Unsubscribe-Post (one-click)
