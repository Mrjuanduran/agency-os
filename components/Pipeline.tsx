import Link from 'next/link';
import { STAGES, STAGE_DOT, STAGE_TEXT, TYPE_LABEL, ago } from '@/lib/crm';

type Agent = { id: string; label: string };
const sel = 'h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100';

export default function Pipeline({ leads, base, view, type, stage, agent, agents, names }: {
  leads: any[]; base: string; view: 'k' | 'l'; type: string; stage: string; agent: string;
  agents?: Agent[]; names: Record<string, string>;
}) {
  const href = (v: string) => {
    const p = new URLSearchParams({ v });
    if (type) p.set('type', type);
    if (stage) p.set('stage', stage);
    if (agent) p.set('agent', agent);
    return `?${p.toString()}`;
  };
  const who = (id: string | null) => (id ? names[id] ?? '—' : 'Sin asignar');
  const meta = (l: any) =>
    [l.state, l.age ? `${l.age} años` : null, l.qualification_data?.budget_label].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="v" value={view} />
        <h1 className="mr-auto text-lg font-semibold">Pipeline <span className="font-mono text-sm text-slate-400">{leads.length}</span></h1>
        <select name="type" defaultValue={type} className={sel} aria-label="Tipo">
          <option value="">Todos los tipos</option><option value="client">Cliente IUL / LB</option><option value="recruitment">Reclutamiento</option>
        </select>
        <select name="stage" defaultValue={stage} className={sel} aria-label="Etapa">
          <option value="">Todas las etapas</option>{STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        {agents && (
          <select name="agent" defaultValue={agent} className={sel} aria-label="Agente">
            <option value="">Todos los agentes</option><option value="none">Sin asignar</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        )}
        <button className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Filtrar</button>
        <div className="flex rounded-lg border border-slate-700 p-0.5 text-sm">
          {([['k', 'Kanban'], ['l', 'Lista']] as const).map(([v, t]) => (
            <Link key={v} href={href(v)} className={`flex h-9 items-center rounded-md px-3 ${view === v ? 'bg-slate-700 text-white' : 'text-slate-300'}`}>{t}</Link>
          ))}
        </div>
      </form>

      {view === 'k' ? (
        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[1140px] grid-cols-6 gap-3 xl:min-w-0">
            {STAGES.map((s) => {
              const col = leads.filter((l) => l.stage === s);
              return (
                <div key={s} className="min-h-[160px] rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                  <div className="mb-2 flex items-center justify-between px-1 text-xs">
                    <span className={`flex items-center gap-1.5 font-medium ${STAGE_TEXT[s]}`}><i className={`h-2 w-2 rounded-full ${STAGE_DOT[s]}`} />{s}</span>
                    <span className="font-mono text-slate-400">{col.length}</span>
                  </div>
                  <div className="space-y-2">
                    {col.map((l) => (
                      <Link key={l.id} href={`${base}/${l.id}`} className="block rounded-lg border border-slate-800 bg-slate-900 p-3 hover:border-emerald-500/60">
                        <div className="flex items-start justify-between gap-2">
                          <b className="truncate text-sm">{l.full_name}</b>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${l.lead_type === 'client' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-violet-400/10 text-violet-300'}`}>{l.lead_type === 'client' ? 'IUL/LB' : 'RECLUT.'}</span>
                        </div>
                        <div className="mt-1 truncate text-xs text-slate-400">{meta(l) || l.email}</div>
                        <div className="mt-2 flex justify-between text-[11px] text-slate-400"><span className="truncate">{who(l.assigned_agent_id)}</span><span className="shrink-0 pl-2">{ago(l.created_at)}</span></div>
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <table className="w-full min-w-[860px] table-fixed text-sm">
            <colgroup>{[240, 130, 170, 190, 200, 100].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
              {['Lead', 'Tipo', 'Etapa', 'Agente', 'Datos', 'Creado'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-slate-800 hover:bg-white/[0.03]">
                  <td className="truncate py-3 pr-3"><Link href={`${base}/${l.id}`} className="block truncate font-medium text-emerald-300 hover:underline">{l.full_name}</Link><div className="truncate text-xs text-slate-500">{l.email}{l.unsubscribed ? ' · baja' : ''}</div></td>
                  <td className="py-3 pr-3 text-xs">{TYPE_LABEL[l.lead_type]}</td>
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
