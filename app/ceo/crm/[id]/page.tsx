import { notFound } from 'next/navigation';
import LeadDetail from '@/components/LeadDetail';
import { requireRole } from '@/lib/auth';
import { LEAD_COLS } from '@/lib/crm';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { loadTasks, taskAssignees } from '@/lib/tasks';

export const dynamic = 'force-dynamic';

export default async function CeoLead({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb, profile } = await requireRole(['ceo']);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const { data: lead } = await sb.from('leads').select(LEAD_COLS).eq('id', id).maybeSingle();
  if (!lead) notFound();
  const [{ data: messages }, { data: ag }, { data: c }, dupRes, tasks, assignees] = await Promise.all([
    sb.from('messages').select('id,channel,sender_type,subject,body,created_at').eq('lead_id', id).order('created_at'),
    sb.from('agents').select('id,npn,profiles(full_name)'),
    supabaseAdmin().from('leads').select('email,phone').eq('id', id).maybeSingle(), // el contacto solo se lee en el servidor
    lead.dup_of ? sb.from('leads').select('id,full_name').eq('id', lead.dup_of).maybeSingle() : Promise.resolve({ data: null }),
    loadTasks(sb, { leadId: id }),
    taskAssignees(),
  ]);
  const agents = (ag ?? []).map((a: any) => ({ id: a.id as string, label: (a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`) as string }));
  return <LeadDetail tasks={tasks} assignees={assignees} me={profile.id} lead={lead} messages={messages ?? []} base="/ceo/crm" agents={agents} canReassign isCeo contact={{ email: c?.email, phone: c?.phone, hasPhone: !!c?.phone }} dup={dupRes.data} ok={ok} err={err} />;
}
