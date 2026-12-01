import Pipeline from '@/components/Pipeline';
import { requireRole } from '@/lib/auth';
import { parseFilters } from '@/lib/crm';
import { loadPipeline } from '@/lib/pipeline';

export const dynamic = 'force-dynamic';

export default async function CeoCrm({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { sb } = await requireRole(['ceo']);
  const p = await searchParams;
  const filters = parseFilters(p);
  const view = p.v === 'l' ? 'l' : 'k';
  const [data, { data: ag }] = await Promise.all([loadPipeline(sb, filters, view, true), sb.from('agents').select('id,npn,profiles(full_name)')]);
  const agents = (ag ?? []).map((a: any) => ({ id: a.id as string, label: (a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`) as string }));
  const names = Object.fromEntries(agents.map((a: any) => [a.id, a.label]));
  return <Pipeline {...data} home="/ceo/crm" base="/ceo/crm" newHref="/ceo/crm/new" view={view} filters={filters} agents={agents} names={names} />;
}
