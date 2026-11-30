import Pipeline from '@/components/Pipeline';
import { requireRole } from '@/lib/auth';
import { PIPE_COLS } from '@/lib/crm';

export const dynamic = 'force-dynamic';
type SP = { v?: string; type?: string; stage?: string; agent?: string; label?: string };

export default async function CeoCrm({ searchParams }: { searchParams: Promise<SP> }) {
  const { sb } = await requireRole(['ceo']);
  const p = await searchParams;
  let q = sb.from('leads').select(PIPE_COLS).order('score', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(300);
  if (p.type === 'client' || p.type === 'recruitment') q = q.eq('lead_type', p.type);
  if (p.stage) q = q.eq('stage', p.stage);
  if (p.label === 'premium' || p.label === 'standard' || p.label === 'basic') q = q.eq('score_label', p.label);
  if (p.agent === 'none') q = q.is('assigned_agent_id', null);
  else if (p.agent) q = q.eq('assigned_agent_id', p.agent);
  const [{ data: leads }, { data: ag }] = await Promise.all([q, sb.from('agents').select('id,npn,profiles(full_name)')]);
  const agents = (ag ?? []).map((a: any) => ({ id: a.id as string, label: (a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`) as string }));
  const names = Object.fromEntries(agents.map((a: any) => [a.id, a.label]));
  return <Pipeline leads={leads ?? []} base="/ceo/crm" view={p.v === 'l' ? 'l' : 'k'} type={p.type ?? ''} stage={p.stage ?? ''} agent={p.agent ?? ''} label={p.label ?? ''} agents={agents} names={names} />;
}
