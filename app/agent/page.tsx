import Pipeline from '@/components/Pipeline';
import Ledger from '@/components/Ledger';
import { requireRole } from '@/lib/auth';
import { parseFilters } from '@/lib/crm';
import { loadPipeline } from '@/lib/pipeline';
import { etToday, money, rangeInfo } from '@/lib/kpi';

export const dynamic = 'force-dynamic';
type SP = Record<string, string | undefined>;

export default async function AgentHome({ searchParams }: { searchParams: Promise<SP> }) {
  const { sb } = await requireRole(['agent']);
  const p = await searchParams;
  // RLS: el agente solo recibe los leads que tiene asignados
  const filters = { ...parseFilters(p), agent: '' };
  const view = p.v === 'l' ? 'l' : 'k';
  const data = await loadPipeline(sb, filters, view, false);
  // Comisiones propias (RLS: solo sus pólizas; sin overrides ni finanzas globales)
  const info = rangeInfo('mes');
  const { data: brief } = await sb.from('briefings').select('body').eq('on_date', etToday()).eq('audience', 'agent').maybeSingle();
  const [{ data: me }, { data: pol }] = await Promise.all([
    sb.from('agents').select('comp_level,persistence_rate').maybeSingle(),
    sb.from('policies').select('annualized_premium,agent_comp_level,status,issued_at'),
  ]);
  const P = (pol ?? []).map((x: any) => ({ ap: Number(x.annualized_premium), al: Number(x.agent_comp_level), status: x.status, d: x.issued_at }));
  const iss = P.filter((x: any) => x.status === 'issued' && x.d && x.d >= info.date);
  const uwp = P.filter((x: any) => x.status === 'underwriting');
  const kpis: [string, string][] = [
    ['Producción (30 días)', money(iss.reduce((t: number, x: any) => t + x.ap, 0))],
    [`Mi comisión @ ${Number(me?.comp_level ?? 0)}%`, money(iss.reduce((t: number, x: any) => t + (x.ap * x.al) / 100, 0))],
    ['En underwriting', money(uwp.reduce((t: number, x: any) => t + (x.ap * x.al) / 100, 0))],
    ['Mi persistencia', `${Number(me?.persistence_rate ?? 100)}%`],
  ];
  const names = Object.fromEntries(data.leads.filter((l: any) => l.assigned_agent_id).map((l: any) => [l.assigned_agent_id, 'Tú']));
  return (
    <div className="space-y-5">
      {brief && (
        <section className="rounded-xl border border-accent/40 bg-accent/10 p-4">
          <h2 className="mb-2 text-sm font-extrabold text-accent">Tus prioridades de hoy</h2>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">{brief.body}</pre>
        </section>
      )}
      <Ledger items={kpis.map(([label, value]) => ({ label, value }))} />
      <Pipeline {...data} home="/agent" base="/agent/leads" newHref="/agent/leads/new" view={view} filters={filters} names={names} />
    </div>
  );
}
