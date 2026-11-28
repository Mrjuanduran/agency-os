import Pipeline from '@/components/Pipeline';
import { requireRole } from '@/lib/auth';
import { PIPE_COLS } from '@/lib/crm';

export const dynamic = 'force-dynamic';
type SP = { v?: string; type?: string; stage?: string };

export default async function AgentHome({ searchParams }: { searchParams: Promise<SP> }) {
  const { sb } = await requireRole(['agent']);
  const p = await searchParams;
  // RLS: el agente solo recibe los leads que tiene asignados
  let q = sb.from('leads').select(PIPE_COLS).order('created_at', { ascending: false }).limit(300);
  if (p.type === 'client' || p.type === 'recruitment') q = q.eq('lead_type', p.type);
  if (p.stage) q = q.eq('stage', p.stage);
  const { data: leads } = await q;
  const names = Object.fromEntries((leads ?? []).filter((l: any) => l.assigned_agent_id).map((l: any) => [l.assigned_agent_id, 'Tú']));
  return <Pipeline leads={leads ?? []} base="/agent/leads" view={p.v === 'l' ? 'l' : 'k'} type={p.type ?? ''} stage={p.stage ?? ''} agent="" names={names} />;
}
