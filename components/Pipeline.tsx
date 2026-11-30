import Link from 'next/link';
import { STAGES, STAGE_TEXT, TYPE_LABEL, ago } from '@/lib/crm';
import KanbanBoard from './KanbanBoard';
import ScoreBadge from './ScoreBadge';

type Agent = { id: string; label: string };
const sel = 'h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100';

export default function Pipeline({ leads, base, view, type, stage, agent, label = '', agents, names }: {
  leads: any[]; base: string; view: 'k' | 'l'; type: string; stage: string; agent: string; label?: string;
  agents?: Agent[]; names: Record<string, string>;
}) {
  const href = (v: string) => {
    const p = new URLSearchParams({ v });
    if (type) p.set('type', type);
    if (stage) p.set('stage', stage);
    if (agent) p.set('agent', agent);
    if (label) p.set('label', label);
    return `?${p.toString()}`;
  };
  const who = (id: string | null) => (id ? names[id] ?? '—' : 'Sin asignar');
  const meta = (l: any) => [l.state, l.age ? `${l.age} años` : null, l.qualification_data?.budget_label].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="v" value={view} />
        <h1 className="mr-auto text-lg font-semibold">Pipeline <span className="font-mono text-sm text-slate-400">{leads.length}</span></h1>
        <select name="type" defaultValue={type} className={sel} aria-label="Tipo"><option value="">Todos los tipos</option><option value="client">Cliente IUL / LB</option><option value="recruitment">Reclutamiento</option></select>
        <select name="label" defaultValue={label} className={sel} aria-label="Calificación"><option value="">Toda calificación</option><option value="premium">Premium</option><option value="standard">Estándar</option><option value="basic">Básico</option></select>
        <select name="stage" defaultValue={stage} className={sel} aria-label="Etapa"><option value="">Todas las etapas</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
        {agents && (
          <select name="agent" defaultValue={agent} className={sel} aria-label="Agente"><option value="">Todos los agentes</option><option value="none">Sin asignar</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
        )}
        <button className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Filtrar</button>
        <div className="flex rounded-lg border border-slate-700 p-0.5 text-sm">
          {([['k', 'Kanban'], ['l', 'Lista']] as const).map(([v, t]) => (
            <Link key={v} href={href(v)} className={`flex h-9 items-center rounded-md px-3 ${view === v ? 'bg-slate-700 text-white' : 'text-slate-300'}`}>{t}</Link>
          ))}
        </div>
      </form>

      {view === 'k' ? <KanbanBoard leads={leads} base={base} names={names} /> : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <table className="w-full min-w-[960px] table-fixed text-sm">
            <colgroup>{[230, 120, 130, 170, 190, 190, 90].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
              {['Lead', 'Tipo', 'Calificación', 'Etapa', 'Agente', 'Datos', 'Creado'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-slate-800">
                  <td className="truncate py-3 pr-3"><Link href={`${base}/${l.id}`} className="block truncate font-medium text-emerald-300 hover:underline">{l.full_name}</Link>{l.dup_of && <div className="text-[10px] text-red-300">Posible duplicado</div>}</td>
                  <td className="py-3 pr-3 text-xs">{TYPE_LABEL[l.lead_type]}</td>
                  <td className="py-3 pr-3"><ScoreBadge label={l.score_label} score={l.score} /></td>
                  <td className={`py-3 pr-3 text-xs ${STAGE_TEXT[l.stage]}`}>{l.stage}</td>
                  <td className="truncate py-3 pr-3 text-xs">{who(l.assigned_agent_id)}</td>
                  <td className="truncate py-3 pr-3 text-xs text-slate-400">{meta(l) || '—'}</td>
                  <td className="py-3 text-xs text-slate-400">{ago(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!leads.length && <p className="rounded-xl border border-slate-800 p-6 text-center text-sm text-slate-400">No hay leads con estos filtros.</p>}
    </div>
  );
}
