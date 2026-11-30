import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { runTick } from '@/lib/engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET ?? '';
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!secret || secret.length < 16) return false;
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(req: Request) {
  if (!authorized(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const summary = await runTick();
  return NextResponse.json({ ok: true, summary });
}
export const POST = handle;
export const GET = handle;
