import { notFound } from 'next/navigation';
import LeadDetail from '@/components/LeadDetail';
import { requireRole } from '@/lib/auth';
import { LEAD_COLS } from '@/lib/crm';

export const dynamic = 'force-dynamic';

export default async function CeoLead({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { sb } = await requireRole(['ceo']);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const { data: lead } = await sb.from('leads').select(LEAD_COLS).eq('id', id).maybeSingle();
  if (!lead) notFound();
  const [{ data: messages }, { data: ag }] = await Promise.all([
    sb.from('messages').select('id,channel,sender_type,subject,body,created_at').eq('lead_id', id).order('created_at'),
    sb.from('agents').select('id,npn,profiles(full_name)'),
  ]);
  const agents = (ag ?? []).map((a: any) => ({ id: a.id as string, label: (a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`) as string }));
  return <LeadDetail lead={lead} messages={messages ?? []} base="/ceo/crm" agents={agents} canReassign ok={ok} err={err} />;
}
