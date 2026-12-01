import Link from 'next/link';
import { PAGE_SIZE, STAGES, STAGE_TEXT, TYPE_LABEL, ago, filterQuery, type Filters } from '@/lib/crm';
import KanbanBoard from './KanbanBoard';
import ScoreBadge from './ScoreBadge';

type Agent = { id: string; label: string };
const sel = 'h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100';
const ghost = 'inline-flex h-10 items-center rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:bg-slate-800';

export default function Pipeline({ leads, total, counts, home, base, newHref, view, filters: f, agents, names }: {
  leads: any[]; total: number; counts: Record<string, number>; home: string; base: string; newHref: string; view: 'k' | 'l'; filters: Filters;
  agents?: Agent[]; names: Record<string, string>;
}) {
  const href = (extra: Record<string, string>) => `${home}?${filterQuery(f, { v: view, ...extra })}`;
  const who = (id: string | null) => (id ? names[id] ?? '—' : 'Sin asignar');
  const meta = (l: any) => [l.state, l.age ? `${l.age} años` : null, l.qualification_data?.budget_label].filter(Boolean).join(' · ');
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = !!(f.q || f.type || f.stage || f.agent || f.label);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-lg font-semibold">Pipeline <span className="font-mono text-sm text-slate-400">{total}</span></h1>
        {agents && <a href={`/api/export/leads?${filterQuery(f)}`} className={ghost}>Exportar CSV</a>}
        <Link href={newHref} className="inline-flex h-10 items-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">+ Nuevo lead</Link>
      </div>
      {/* key: al cambiar los filtros desde un enlace, los campos muestran el valor nuevo */}
      <form method="get" action={home} key={filterQuery(f)} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="v" value={view} />
        <input type="search" name="q" defaultValue={f.q} maxLength={80} aria-label="Buscar" placeholder={agents ? 'Buscar nombre, correo o teléfono' : 'Buscar por nombre'} className={`${sel} w-full sm:w-72`} />
        <select name="type" defaultValue={f.type} className={sel} aria-label="Tipo"><option value="">Todos los tipos</option><option value="client">Cliente IUL / LB</option><option value="recruitment">Reclutamiento</option></select>
        <select name="label" defaultValue={f.label} className={sel} aria-label="Calificación"><option value="">Toda calificación</option><option value="premium">Premium</option><option value="standard">Estándar</option><option value="basic">Básico</option></select>
        <select name="stage" defaultValue={f.stage} className={sel} aria-label="Etapa"><option value="">Todas las etapas</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
        {agents && (
          <select name="agent" defaultValue={f.agent} className={sel} aria-label="Agente"><option value="">Todos los agentes</option><option value="none">Sin asignar</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
        )}
        <button className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Buscar</button>
        {filtered && <Link href={`${home}?v=${view}`} className="text-sm text-slate-400 underline">Limpiar</Link>}
        <div className="ml-auto flex rounded-lg border border-slate-700 p-0.5 text-sm">
          {([['k', 'Kanban'], ['l', 'Lista']] as const).map(([v, t]) => (
            <Link key={v} href={`${home}?${filterQuery(f, { v })}`} className={`flex h-9 items-center rounded-md px-3 ${view === v ? 'bg-slate-700 font-semibold text-slate-100' : 'text-slate-300'}`}>{t}</Link>
          ))}
        </div>
      </form>

      {view === 'k' ? <KanbanBoard leads={leads} counts={counts} listHref={`${home}?${filterQuery({ ...f, stage: '' }, { v: 'l' })}`} base={base} names={names} /> : (
        <>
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
          {(pages > 1 || f.page > 1) && (
            <nav aria-label="Páginas" className="flex items-center justify-between gap-3 text-sm text-slate-300">
              {f.page > 1 ? <Link className={ghost} href={href({ page: String(Math.min(f.page - 1, pages)) })}>← Anterior</Link> : <span />}
              <span>Página {f.page} de {pages}</span>
              {f.page < pages ? <Link className={ghost} href={href({ page: String(f.page + 1) })}>Siguiente →</Link> : <span />}
            </nav>
          )}
        </>
      )}
      {!total && <p className="rounded-xl border border-slate-800 p-6 text-center text-sm text-slate-400">{filtered ? 'No hay leads con esta búsqueda.' : 'Todavía no hay leads.'}</p>}
    </div>
  );
}
