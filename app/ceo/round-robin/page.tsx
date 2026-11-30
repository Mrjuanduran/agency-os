import { requireRole } from '@/lib/auth';
import { etToday, etMidnightIso, licenseChip } from '@/lib/kpi';
import { ago } from '@/lib/crm';
import { togglePremium, toggleRotation, updateAgent } from '@/app/actions/team';

export const dynamic = 'force-dynamic';
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100';
const STATUS: Record<string, string> = { active: 'Activo', paused: 'Pausado', inactive: 'Inactivo' };

export default async function RoundRobin({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  const sp = await searchParams;
  const today = etToday();
  const startToday = etMidnightIso(today);
  const [{ data: ag }, { data: ls }] = await Promise.all([
    sb.from('agents').select('id,npn,status,round_robin_active,license_state,license_expiration,comp_level,premium_eligible,last_lead_assigned_at,created_at,profiles(full_name,email)').order('created_at'),
    sb.from('leads').select('assigned_agent_id,created_at').not('assigned_agent_id', 'is', null).limit(5000),
  ]);
  const agents = ag ?? [];
  const eligible = (a: any) => a.status === 'active' && a.round_robin_active && a.license_expiration && a.license_expiration >= today;
  const queue = agents.filter(eligible).sort((a: any, b: any) =>
    String(a.last_lead_assigned_at).localeCompare(String(b.last_lead_assigned_at)) || String(a.created_at).localeCompare(String(b.created_at)));
  const nameOf = (a: any) => a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`;
  const count = (id: string, since?: string) => (ls ?? []).filter((l: any) => l.assigned_agent_id === id && (!since || l.created_at >= since)).length;
  const why = (a: any) =>
    a.status !== 'active' ? `Estado: ${STATUS[a.status]?.toLowerCase()}` : !a.round_robin_active ? 'Rotación pausada'
    : !a.license_expiration || a.license_expiration < today ? 'Sin licencia vigente' : '';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Round-Robin</h1>
        <p className="mt-1 text-sm text-slate-300">Los leads de cliente rotan entre agentes con estado activo, rotación activada y licencia vigente. Reclutamiento no entra en la rotación.</p>
      </div>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="mb-2 text-sm font-semibold">Orden de la fila</h2>
        {queue.length ? (
          <ol className="flex flex-wrap gap-2 text-sm">
            {queue.map((a: any, i: number) => (
              <li key={a.id} className={`rounded-lg border px-3 py-1.5 ${i === 0 ? 'border-emerald-400 bg-emerald-400/10 text-white' : 'border-slate-700 text-slate-300'}`}>
                <span className="mr-1.5 font-mono text-xs text-emerald-300">{i + 1}</span>{nameOf(a)}{i === 0 && <span className="ml-2 text-[10px] text-emerald-300">recibe el próximo</span>}
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-amber-300">Ningún agente es elegible ahora: los leads nuevos quedarán sin asignar hasta que actives a alguien con licencia vigente.</p>}
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((a: any) => {
          const [lc, lt] = licenseChip(a.license_expiration);
          const elig = eligible(a);
          const reason = why(a);
          return (
            <section key={a.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><div className="truncate font-semibold">{nameOf(a)}</div><div className="truncate text-xs text-slate-400">{a.profiles?.email ?? 'Sin usuario asociado'} · NPN {a.npn ?? '—'}</div></div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] ${elig ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-500/20 text-slate-300'}`}>{elig ? 'Recibiendo leads' : 'Fuera de la fila'}</span>
              </div>
              {!elig && <p className="mt-2 text-xs text-amber-300">{reason}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-1 text-[11px] ${lt}`}>{lc}{a.license_state ? ` · ${a.license_state}` : ''}</span><span className="rounded-full bg-slate-700/60 px-2 py-1 font-mono text-[11px] text-slate-200">Nivel {Number(a.comp_level)}%</span></div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['Hoy', count(a.id, startToday)], ['Total', count(a.id)], ['Último', a.last_lead_assigned_at && !String(a.last_lead_assigned_at).startsWith('1970') ? ago(a.last_lead_assigned_at) : '—']].map(([t, v]) => (
                  <div key={String(t)} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2"><dt className="text-[11px] text-slate-400">{t}</dt><dd className="font-mono text-sm font-semibold">{v}</dd></div>
                ))}
              </dl>
              <form action={toggleRotation} className="mt-3">
                <input type="hidden" name="agentId" value={a.id} /><input type="hidden" name="returnTo" value="/ceo/round-robin" />
                <input type="hidden" name="on" value={a.round_robin_active ? '0' : '1'} />
                <button className={`h-10 w-full rounded-lg text-sm font-semibold ${a.round_robin_active ? 'border border-slate-600 text-slate-100 hover:bg-slate-800' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
                  {a.round_robin_active ? 'Pausar rotación' : 'Activar rotación'}
                </button>
              </form>
              <form action={togglePremium} className="mt-2">
                <input type="hidden" name="agentId" value={a.id} /><input type="hidden" name="returnTo" value="/ceo/round-robin" />
                <input type="hidden" name="on" value={a.premium_eligible ? '0' : '1'} />
                <button className={`h-10 w-full rounded-lg border text-sm ${a.premium_eligible ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-slate-600 text-slate-200 hover:bg-slate-800'}`}>
                  {a.premium_eligible ? '⭐ Recibe primero los leads Premium' : 'Darle prioridad en leads Premium'}
                </button>
              </form>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs text-emerald-300">Editar licencia, nivel y estado</summary>
                <form action={updateAgent} className="mt-3 space-y-2">
                  <input type="hidden" name="agentId" value={a.id} /><input type="hidden" name="returnTo" value="/ceo/round-robin" />
                  <input name="npn" defaultValue={a.npn ?? ''} placeholder="NPN" aria-label="NPN" className={field} />
                  <div className="grid grid-cols-2 gap-2">
                    <input name="license_state" maxLength={2} defaultValue={a.license_state ?? ''} placeholder="Estado (FL)" aria-label="Estado de la licencia" className={`${field} uppercase`} />
                    <input name="license_expiration" type="date" defaultValue={a.license_expiration ?? ''} aria-label="Vencimiento de la licencia" className={field} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input name="comp_level" type="number" step="0.5" min="0" max="150" defaultValue={Number(a.comp_level)} aria-label="Nivel de comisión" className={field} />
                    <select name="status" defaultValue={a.status} aria-label="Estado" className={field}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </div>
                  <button className="h-10 w-full rounded-lg border border-emerald-500 bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700">Guardar cambios</button>
                </form>
              </details>
            </section>
          );
        })}
        {!agents.length && <p className="rounded-xl border border-slate-800 p-6 text-sm text-slate-300">Todavía no hay agentes. Créalos en “Equipo y accesos”.</p>}
      </div>
    </div>
  );
}
