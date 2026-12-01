import { notFound } from 'next/navigation';
import LeadDetail from '@/components/LeadDetail';
import { requireRole } from '@/lib/auth';
import { LEAD_COLS } from '@/lib/crm';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { loadTasks } from '@/lib/tasks';

export const dynamic = 'force-dynamic';

export default async function AgentLead({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb, profile } = await requireRole(['agent']);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const { data: lead } = await sb.from('leads').select(LEAD_COLS).eq('id', id).maybeSingle(); // RLS: solo los suyos
  if (!lead) notFound();
  const tenMin = new Date(Date.now() - 10 * 60e3).toISOString();
  const [{ data: messages }, { data: rev }, { data: c }, dupRes, tasks] = await Promise.all([
    sb.from('messages').select('id,channel,sender_type,subject,body,created_at').eq('lead_id', id).order('created_at'),
    sb.from('contact_reveals').select('id').eq('lead_id', id).eq('profile_id', profile.id).eq('kind', 'phone').gte('created_at', tenMin).limit(1),
    supabaseAdmin().from('leads').select('phone').eq('id', id).maybeSingle(),
    lead.dup_of ? sb.from('leads').select('id,full_name').eq('id', lead.dup_of).maybeSingle() : Promise.resolve({ data: null }),
    loadTasks(sb, { leadId: id }),
  ]);
  const phone = rev?.length && lead.tcpa_consent ? c?.phone ?? null : null; // el teléfono solo viaja al navegador tras "Mostrar" y con consentimiento
  return <LeadDetail tasks={tasks} me={profile.id} lead={lead} messages={messages ?? []} base="/agent/leads" canReassign={false} isCeo={false} contact={{ email: null, phone, hasPhone: !!c?.phone }} dup={dupRes.data} ok={ok} err={err} />;
}
