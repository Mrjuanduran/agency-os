import { notFound } from 'next/navigation';
import LeadDetail from '@/components/LeadDetail';
import { requireRole } from '@/lib/auth';
import { LEAD_COLS } from '@/lib/crm';

export const dynamic = 'force-dynamic';

export default async function AgentLead({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { sb } = await requireRole(['agent']);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const { data: lead } = await sb.from('leads').select(LEAD_COLS).eq('id', id).maybeSingle(); // RLS: solo los suyos
  if (!lead) notFound();
  const { data: messages } = await sb.from('messages').select('id,channel,sender_type,subject,body,created_at').eq('lead_id', id).order('created_at');
  return <LeadDetail lead={lead} messages={messages ?? []} base="/agent/leads" canReassign={false} ok={ok} err={err} />;
}
