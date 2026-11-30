import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { etToday, RANGES, money, parseRange, rangeInfo, licenseChip, persistenceTone } from '@/lib/kpi';
import { fmtDate, TYPE_LABEL } from '@/lib/crm';
import { updateAgentLevel } from '@/app/actions/team';

export const dynamic = 'force-dynamic';
const CITA = ['Cita Agendada', 'No Show', 'Aplicación Enviada', 'Póliza Emitida'];
const sum = (a: any[], f: (x: any) => number) => a.reduce((s, x) => s + f(x), 0);

export default async function CommandCenter({ searchParams }: { searchParams: Promise<{ r?: string; ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  const sp = await searchParams;
  const r = parseRange(sp.r);
  const info = rangeInfo(r);
  const [{ data: st }, { data: ag }, { data: pol }, { data: leads }, { data: recent }] = await Promise.all([
    sb.from('agency_settings').select('ceo_comp_level,ad_spend_clients,ad_spend_recruit').eq('id', 1).maybeSingle(),
    sb.from('agents').select('id,npn,status,license_expiration,comp_level,persistence_rate,profiles(full_name)').order('created_at'),
    sb.from('policies').select('agent_id,annualized_premium,agent_comp_level,ceo_comp_level,status,issued_at'),
    sb.from('leads').select('lead_type,stage,created_at').gte('created_at', info.iso).limit(5000),
    sb.from('leads').select('id,full_name,lead_type,stage,created_at').order('created_at', { ascending: false }).limit(6),
  ]);

  const { data: brief } = await sb.from('briefings').select('body').eq('on_date', etToday()).eq('audience', 'ceo').maybeSingle();
  const P = (pol ?? []).map((p: any) => ({ ...p, ap: Number(p.annualized_premium), al: Number(p.agent_comp_level), cl: Number(p.ceo_comp_level) }));
  const issued = (p: any) => p.status === 'issued' && p.issued_at && p.issued_at >= info.date;
  const uw = (p: any) => p.status === 'underwriting';
  const ovrOf = (p: any) => (p.agent_id ? (p.ap * Math.max(0, p.cl - p.al)) / 100 : 0);
  const myI = P.filter((p: any) => !p.agent_id && issued(p));
  const teamI = P.filter((p: any) => p.agent_id && issued(p));
  const pipeComm = sum(P.filter((p: any) => !p.agent_id && uw(p)), (p) => (p.ap * p.cl) / 100) + sum(P.filter((p: any) => p.agent_id && uw(p)), ovrOf);
  const pipeAP = sum(P.filter(uw), (p) => p.ap);
  const life = P.filter((p: any) => ['issued', 'at_risk', 'lapsed'].includes(p.status));
  const agents = ag ?? [];
  const pers = life.length ? (life.filter((p: any) => p.status !== 'lapsed').length / life.length) * 100
    : agents.length ? sum(agents, (a) => Number(a.persistence_rate)) / agents.length : 100;
  const ceoLevel = Number(st?.ceo_comp_level ?? 90);
  const ovr = sum(teamI, ovrOf);

  const rows = agents.map((a: any) => {
    const mine = P.filter((p: any) => p.agent_id === a.id);
    const lvl = Number(a.comp_level);
    return { a, lvl, prod: sum(mine.filter(issued), (p) => p.ap), ovr: sum(mine.filter(issued), ovrOf), per: Number(a.persistence_rate), name: a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}` };
  });

  const funnel = (type: string, spendM: number) => {
    const L = (leads ?? []).filter((l: any) => l.lead_type === type);
    const cit = L.filter((l: any) => CITA.includes(l.stage)).length;
    const closed = L.filter((l: any) => l.stage === 'Póliza Emitida').length;
    const spend = (spendM * info.days) / 30;
    return { n: L.length, cit, show: cit - L.filter((l: any) => l.stage === 'No Show').length, closed, spend, cpl: L.length ? spend / L.length : 0, cpa: closed ? spend / closed : 0 };
  };
  const funnels = [
    { title: 'Clientes IUL / Living Benefits', color: 'bg-emerald-500', ...funnel('client', Number(st?.ad_spend_clients ?? 0)) },
    { title: 'Reclutamiento de agentes', color: 'bg-violet-500', ...funnel('recruitment', Number(st?.ad_spend_recruit ?? 0)) },
  ];

  const kpis: [string, string, string][] = [
    ['Producción personal', money(sum(myI, (p) => p.ap)), `${money(sum(myI, (p) => (p.ap * p.cl) / 100))} de comisión @ ${ceoLevel}%`],
    ['Overrides de sub-agencia', money(ovr), `sobre ${money(sum(teamI, (p) => p.ap))} de AP del equipo`],
    ['Pipeline en underwriting', money(pipeComm), `${money(pipeAP)} de AP pendiente de emisión`],
    ['Persistencia / retención', `${pers.toFixed(1)}%`, life.length ? 'pólizas activas sin lapso' : 'sin pólizas emitidas aún'],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Command Center</h1>
        <div className="flex rounded-lg border border-slate-700 p-0.5 text-sm">
          {RANGES.map(([k, label]) => (
            <Link key={k} href={`/ceo?r=${k}`} className={`flex h-9 items-center rounded-md px-3 ${r === k ? 'bg-slate-700 text-white' : 'text-slate-300'}`}>{label}</Link>
          ))}
        </div>
      </div>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}

      {brief && (
        <section className="rounded-xl border border-emerald-900 bg-emerald-950/30 p-4">
          <h2 className="mb-2 text-sm font-semibold text-emerald-300">Briefing de hoy</h2>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">{brief.body}</pre>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([t, v, sub]) => (
          <div key={t} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-300">{t}</div>
            <div className="mt-2 font-mono text-2xl font-semibold text-emerald-300">{v}</div>
            <div className="mt-1 text-[11px] leading-snug text-slate-400">{sub}</div>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-baseline gap-2">
          <h2 className="text-sm font-semibold">Sub-agencia y overrides</h2>
          <span className="text-xs text-slate-400">Tu nivel de contrato: {ceoLevel}% · override = tu nivel − nivel del agente</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] table-fixed text-sm">
            <colgroup>{[200, 150, 90, 150, 120, 120, 150, 120].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                {['Agente', 'Licencia', 'Nivel', 'Tu override', 'Producción', 'Override $', 'Persistencia', 'Editar nivel'].map((h) => (
                  <th key={h} className={`py-2 pr-3 font-medium ${h === 'Producción' || h === 'Override $' ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, lvl, prod, ovr: o, per, name }: any) => {
                const [lc, lt] = licenseChip(a.license_expiration);
                const [pc, pt] = persistenceTone(per);
                return (
                  <tr key={a.id} className="border-t border-slate-800">
                    <td className="truncate py-3 pr-3 font-medium">{name}{a.status !== 'active' && <span className="ml-2 text-[10px] text-amber-300">{a.status === 'paused' ? 'pausado' : 'inactivo'}</span>}</td>
                    <td className="py-3 pr-3"><span className={`rounded-full px-2 py-1 text-[11px] ${lt}`}>{lc}</span></td>
                    <td className="py-3 pr-3 font-mono">{lvl}%</td>
                    <td className="py-3 pr-3 font-mono text-xs text-slate-300">{ceoLevel}% − {lvl}% = <b className="text-violet-300">{Math.max(0, ceoLevel - lvl)}%</b></td>
                    <td className="py-3 pr-3 text-right font-mono">{money(prod)}</td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold text-emerald-300">{money(o)}</td>
                    <td className="py-3 pr-3"><span className={`rounded-full px-2 py-1 font-mono text-[11px] ${pc}`}>{per}% · {pt}</span></td>
                    <td className="py-3">
                      <form action={updateAgentLevel} className="flex gap-1">
                        <input type="hidden" name="agentId" value={a.id} />
                        <input type="hidden" name="returnTo" value={`/ceo?r=${r}`} />
                        <input name="comp_level" type="number" step="0.5" min="0" max="150" defaultValue={lvl} aria-label={`Nivel de ${name}`} className="h-9 w-16 rounded-md border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100" />
                        <button className="h-9 rounded-md border border-slate-600 px-2.5 text-xs text-slate-100 hover:bg-slate-800">Guardar</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="py-6 text-center text-slate-400">Aún no hay agentes. Créalos en “Equipo y accesos”.</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot><tr className="border-t border-slate-600 font-semibold">
                <td className="py-3 pr-3" colSpan={4}>Total del equipo</td>
                <td className="py-3 pr-3 text-right font-mono">{money(sum(rows, (x) => x.prod))}</td>
                <td className="py-3 pr-3 text-right font-mono text-emerald-300">{money(sum(rows, (x) => x.ovr))}</td>
                <td colSpan={2} />
              </tr></tfoot>
            )}
          </table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {funnels.map((f) => {
          const steps: [string, number][] = [['Leads', f.n], ['Citas agendadas', f.cit], ['Citas asistidas', f.show], ['Cierres', f.closed]];
          return (
            <section key={f.title} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h2 className="mb-3 text-sm font-semibold">{f.title}</h2>
              <div className="space-y-2.5">
                {steps.map(([label, n]) => (
                  <div key={label}>
                    <div className="mb-1 flex justify-between text-xs"><span className="text-slate-300">{label}</span><span className="font-mono">{n}</span></div>
                    <div className="h-2.5 rounded-full bg-slate-800"><div className={`h-2.5 rounded-full ${f.color}`} style={{ width: `${f.n ? Math.max(3, (n / f.n) * 100) : 0}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[['Inversión est.', money(f.spend)], ['CPL', f.n ? `$${f.cpl.toFixed(2)}` : '—'], ['CPA', f.closed ? `$${f.cpa.toFixed(2)}` : '—']].map(([t, v]) => (
                  <div key={t} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"><div className="text-[11px] text-slate-400">{t}</div><div className="font-mono text-base font-semibold">{v}</div></div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="-mt-3 text-[11px] text-slate-400">La inversión se calcula a partir del gasto mensual que definas en Configuración, prorrateado al rango elegido.</p>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Últimos leads</h2><Link href="/ceo/crm" className="text-xs text-emerald-300 hover:underline">Ver pipeline completo</Link></div>
        <ul className="divide-y divide-slate-800 text-sm">
          {(recent ?? []).map((l: any) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <Link href={`/ceo/crm/${l.id}`} className="font-medium text-emerald-300 hover:underline">{l.full_name}</Link>
              <span className="text-xs text-slate-300">{TYPE_LABEL[l.lead_type]} · {l.stage}</span>
              <span className="font-mono text-xs text-slate-400">{fmtDate(l.created_at)}</span>
            </li>
          ))}
          {!recent?.length && <li className="py-4 text-center text-slate-400">Todavía no hay leads.</li>}
        </ul>
      </section>
    </div>
  );
}
