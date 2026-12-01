import { NextResponse } from 'next/server';
import { handleCalEvent, verifyCalSignature } from '@/lib/cal';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const secret = () => process.env.CAL_WEBHOOK_SECRET ?? '';

// Abrir esta dirección en el navegador permite comprobar que está desplegada y configurada.
export async function GET() {
  return NextResponse.json({ ok: true, configurado: secret().length >= 16 });
}

export async function POST(req: Request) {
  if (secret().length < 16) return NextResponse.json({ ok: false, error: 'Falta CAL_WEBHOOK_SECRET' }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 200_000 || !verifyCalSignature(raw, req.headers.get('x-cal-signature-256') ?? '', secret())) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let body: any;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const event = String(body?.triggerEvent ?? '');
  if (event === 'PING') return NextResponse.json({ ok: true });
  try {
    const r = await handleCalEvent(supabaseAdmin(), event, body?.payload ?? body);
    console.log('cal webhook', event, r.handled ? 'aplicado' : r.reason, r.leadId ?? '');
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error('cal webhook error', event, e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
