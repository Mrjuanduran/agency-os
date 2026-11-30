import Pipeline from '@/components/Pipeline';
import { requireRole } from '@/lib/auth';
import { PIPE_COLS } from '@/lib/crm';
import { etToday, money, rangeInfo } from '@/lib/kpi';

export const dynamic = 'force-dynamic';
type SP = { v?: string; type?: string; stage?: string; label?: string };

export default async function AgentHome({ searchParams }: { searchParams: Promise<SP> }) {
  const { sb } = await requireRole(['agent']);
  const p = await searchParams;
  // RLS: el agente solo recibe los leads que tiene asignados
  let q = sb.from('leads').select(PIPE_COLS).order('score', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(300);
  if (p.type === 'client' || p.type === 'recruitment') q = q.eq('lead_type', p.type);
  if (p.stage) q = q.eq('stage', p.stage);
  if (p.label === 'premium' || p.label === 'standard' || p.label === 'basic') q = q.eq('score_label', p.label);
  const { data: leads } = await q;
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
  const names = Object.fromEntries((leads ?? []).filter((l: any) => l.assigned_agent_id).map((l: any) => [l.assigned_agent_id, 'Tú']));
  return (
    <div className="space-y-5">
      {brief && (
        <section className="rounded-xl border border-emerald-900 bg-emerald-950/30 p-4">
          <h2 className="mb-2 text-sm font-semibold text-emerald-300">Tus prioridades de hoy</h2>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">{brief.body}</pre>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([t, v]) => (
          <div key={t} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-300">{t}</div><div className="mt-2 font-mono text-2xl font-semibold text-emerald-300">{v}</div>
          </div>
        ))}
      </div>
      <Pipeline leads={leads ?? []} base="/agent/leads" view={p.v === 'l' ? 'l' : 'k'} type={p.type ?? ''} stage={p.stage ?? ''} agent="" label={p.label ?? ''} names={names} />
    </div>
  );
}
