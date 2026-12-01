import { NextResponse } from 'next/server';
import { getSessionProfile } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { SCORE_LABEL } from '@/lib/crm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Avisos según el rol. Solo devuelve nombres y enlaces: nunca correo ni teléfono.
export async function GET(req: Request) {
  const s = await getSessionProfile();
  if (!s?.profile) return NextResponse.json({ items: [] }, { status: 401 });
  const floor = Date.now() - 24 * 3600e3;
  const asked = Date.parse(new URL(req.url).searchParams.get('since') ?? '');
  const since = new Date(Math.max(Number.isFinite(asked) ? asked : Date.now() - 60e3, floor)).toISOString();
  const now = new Date().toISOString();
  const admin = supabaseAdmin();
  const role = s.profile.role;
  const items: any[] = [];

  if (role === 'ceo') {
    const { data } = await admin.from('leads').select('id,full_name,lead_type,score,score_label,created_at').gt('created_at', since).order('created_at', { ascending: false }).limit(20);
    for (const l of data ?? []) items.push({
      id: `lead:${l.id}`, kind: 'lead', hot: l.score_label === 'premium', at: l.created_at, href: `/ceo/crm/${l.id}`,
      title: l.score_label === 'premium' ? '⭐ Nuevo lead Premium' : 'Nuevo lead',
      body: `${l.full_name} · ${l.lead_type === 'client' ? 'cliente' : 'reclutamiento'}${l.score_label ? ` · ${SCORE_LABEL[l.score_label]} ${l.score}` : ''}`,
    });
  }
  if (role === 'agent') {
    const { data: me } = await admin.from('agents').select('id').eq('profile_id', s.profile.id).maybeSingle();
    if (me) {
      const { data } = await admin.from('leads').select('id,full_name,score,score_label,assigned_at').eq('assigned_agent_id', me.id).gt('assigned_at', since).order('assigned_at', { ascending: false }).limit(20);
      for (const l of data ?? []) items.push({
        id: `assigned:${l.id}:${l.assigned_at}`, kind: 'assigned', hot: l.score_label === 'premium', at: l.assigned_at, href: `/agent/leads/${l.id}`,
        title: l.score_label === 'premium' ? '⭐ Nuevo lead Premium asignado' : 'Nuevo lead asignado',
        body: `${l.full_name}${l.score_label ? ` · ${SCORE_LABEL[l.score_label]} ${l.score}` : ''} · contáctalo cuanto antes`,
      });
    }
  }
  if (role === 'onboarding_specialist') {
    const { data } = await admin.from('leads').select('id,full_name,created_at').eq('lead_type', 'recruitment').gt('created_at', since).order('created_at', { ascending: false }).limit(20);
    for (const l of data ?? []) items.push({ id: `prospect:${l.id}`, kind: 'prospect', hot: false, at: l.created_at, href: '/onboarding', title: 'Nuevo prospecto de reclutamiento', body: l.full_name });
  }
  if (role === 'ceo' || role === 'onboarding_specialist') {
    const { data } = await admin.from('onboarding_events').select('id,created_at,candidates(profiles(full_name))').eq('event', 'ready_for_review').gt('created_at', since).order('created_at', { ascending: false }).limit(20);
    for (const e of data ?? []) items.push({
      id: `review:${e.id}`, kind: 'review', hot: false, at: e.created_at, href: role === 'ceo' ? '/ceo/onboarding' : '/onboarding',
      title: 'Expediente listo para revisión', body: e.candidates?.profiles?.full_name ?? 'Candidato',
    });
  }
  if (role === 'ceo' || role === 'agent') {
    const { data } = await admin.from('lead_tasks').select('id,title,due_at,lead_id').eq('assigned_to', s.profile.id).is('done_at', null).gt('due_at', since).lte('due_at', now).order('due_at', { ascending: false }).limit(20);
    for (const t of data ?? []) items.push({
      id: `task:${t.id}`, kind: 'task', hot: false, at: t.due_at, title: 'Tarea para ahora', body: t.title,
      href: t.lead_id ? `${role === 'ceo' ? '/ceo/crm' : '/agent/leads'}/${t.lead_id}` : `/${role}/tasks`,
    });
  }
  return NextResponse.json({ items, now });
}
