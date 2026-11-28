import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { error } = await supabaseAdmin().from('agents').update({ leads_assigned_today: 0 }).gte('leads_assigned_today', 0);
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 });
}
