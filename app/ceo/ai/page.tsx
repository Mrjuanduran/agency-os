import { requireRole } from '@/lib/auth';
import { etToday } from '@/lib/kpi';
import { fmtDate } from '@/lib/crm';
import { decideOutbox, runBriefingNow, runTickNow, saveAiSettings } from '@/app/actions/ai';

export const dynamic = 'force-dynamic';
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100';
const btn = 'h-10 rounded-lg border border-emerald-500 bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700';
const ghost = 'h-10 rounded-lg border border-slate-600 px-4 text-sm text-slate-100 hover:bg-slate-800';
const DAYS: [string, string][] = [['1', 'Lun'], ['2', 'Mar'], ['3', 'Mié'], ['4', 'Jue'], ['5', 'Vie'], ['6', 'Sáb'], ['7', 'Dom']];

export default async function AiPanel({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  const sp = await searchParams;
  const [{ data: s }, { data: pending }, { data: sent }, { data: runs }, { data: brief }] = await Promise.all([
    sb.from('agency_settings').select('*').eq('id', 1).maybeSingle(),
    sb.from('ai_outbox').select('id,to_email,subject,body,meta,created_at,leads(full_name,lead_type)').eq('status', 'pending').order('created_at'),
    sb.from('ai_outbox').select('id,to_email,subject,status,sent_at,created_at,leads(full_name)').in('status', ['sent', 'failed', 'rejected']).order('created_at', { ascending: false }).limit(15),
    sb.from('ai_runs').select('id,ran_at,summary').order('ran_at', { ascending: false }).limit(6),
    sb.from('briefings').select('subject,body,created_at').eq('on_date', etToday()).eq('audience', 'ceo').maybeSingle(),
  ]);
  const x: any = s ?? {};
  const days = String(x.office_days ?? '1,2,3,4,5').split(',');
  const url = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Motor de IA · horario de oficina</h1>
        <p className="mt-1 text-sm text-slate-300">Trabaja solo dentro del horario que definas: alerta a tus agentes, da seguimiento a leads y candidatos, y te envía el briefing de la mañana.</p>
      </div>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">Control</h2>
          <span className={`rounded-full px-3 py-1 text-xs ${x.ai_enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-500/20 text-slate-300'}`}>{x.ai_enabled ? 'Encendido' : 'Apagado'}</span>
          <span className="text-xs text-slate-400">Última ejecución: {x.last_tick_at ? fmtDate(x.last_tick_at) : 'nunca'}</span>
        </div>
        <form action={saveAiSettings} className="space-y-4">
          <label className="flex items-center gap-3 text-sm text-slate-100"><input type="checkbox" name="ai_enabled" defaultChecked={!!x.ai_enabled} className="h-5 w-5 accent-emerald-500" />Motor de IA encendido</label>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs text-slate-300">Modo
              <select name="ai_mode" defaultValue={x.ai_mode ?? 'supervised'} className={`${field} mt-1.5`}><option value="supervised">Supervisado (apruebas cada correo)</option><option value="auto">Automático</option></select></label>
            <label className="text-xs text-slate-300">Abre (hora ET)<input name="office_start" type="number" min="0" max="23" defaultValue={x.office_start ?? 9} className={`${field} mt-1.5`} /></label>
            <label className="text-xs text-slate-300">Cierra (hora ET)<input name="office_end" type="number" min="1" max="24" defaultValue={x.office_end ?? 18} className={`${field} mt-1.5`} /></label>
            <label className="text-xs text-slate-300">Límite diario de correos a leads<input name="daily_email_limit" type="number" min="1" max="500" defaultValue={x.daily_email_limit ?? 60} className={`${field} mt-1.5`} /></label>
          </div>
          <fieldset className="flex flex-wrap gap-3"><legend className="mb-1 text-xs text-slate-300">Días de trabajo</legend>
            {DAYS.map(([v, l]) => <label key={v} className="flex items-center gap-2 text-sm text-slate-200"><input type="checkbox" name="office_days" value={v} defaultChecked={days.includes(v)} className="h-5 w-5 accent-emerald-500" />{l}</label>)}
          </fieldset>
          <button className={btn}>Guardar</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
          <form action={runTickNow}><button className={ghost}>Ejecutar ahora (prueba)</button></form>
          <form action={runBriefingNow}><button className={ghost}>Generar briefing ahora</button></form>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold">Borradores por aprobar ({pending?.length ?? 0})</h2>
        <div className="space-y-4">
          {(pending ?? []).map((p: any) => (
            <form key={p.id} action={decideOutbox} className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <input type="hidden" name="id" value={p.id} />
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-400"><span>Para: {p.leads?.full_name} · {p.to_email} · {p.leads?.lead_type === 'recruitment' ? 'reclutamiento' : 'cliente'} · seguimiento {Number(p.meta?.step ?? 0) + 1} de 3</span><span>{p.meta?.ai ? 'Redactado por IA' : 'Plantilla fija'}</span></div>
              <input name="subject" defaultValue={p.subject} className={field} aria-label="Asunto" />
              <textarea name="body" defaultValue={p.body} rows={6} className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100" aria-label="Mensaje" />
              <p className="text-[11px] text-slate-400">Al enviar se agregan el pie legal, el enlace de baja{p.meta?.booking_url ? ' y el botón de agenda' : ''}.</p>
              <div className="flex gap-2"><button name="decision" value="approve" className={btn}>Aprobar y enviar</button><button name="decision" value="reject" className={ghost}>Rechazar</button></div>
            </form>
          ))}
          {!pending?.length && <p className="text-sm text-slate-400">No hay borradores pendientes.</p>}
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold">Briefing de hoy</h2>
        {brief ? <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">{brief.body}</pre> : <p className="text-sm text-slate-400">Todavía no se generó el de hoy. Se envía en la primera ejecución del día dentro del horario de oficina.</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="mb-3 text-sm font-semibold">Registro de correos a leads</h2>
          <ul className="space-y-1.5 text-xs">
            {(sent ?? []).map((e: any) => <li key={e.id} className="flex justify-between gap-2 border-t border-slate-800 pt-1.5"><span className="truncate text-slate-200">{e.leads?.full_name} · {e.subject}</span><span className={e.status === 'sent' ? 'text-emerald-300' : 'text-amber-300'}>{e.status === 'sent' ? 'enviado' : e.status === 'rejected' ? 'rechazado' : 'falló'}</span></li>)}
            {!sent?.length && <li className="text-slate-400">Sin envíos todavía.</li>}
          </ul>
        </section>
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="mb-3 text-sm font-semibold">Últimas ejecuciones</h2>
          <ul className="space-y-1.5 text-xs">
            {(runs ?? []).map((r: any) => <li key={r.id} className="border-t border-slate-800 pt-1.5 text-slate-300"><span className="font-mono text-slate-400">{fmtDate(r.ran_at)}</span> · alertas {(r.summary?.velocidad?.agentAlerts ?? 0) + (r.summary?.velocidad?.unassigned ?? 0)} · borradores {r.summary?.seguimiento_leads?.queued ?? 0} · enviados {r.summary?.seguimiento_leads?.sent ?? 0} · candidatos {r.summary?.candidatos?.nudged ?? 0}</li>)}
            {!runs?.length && <li className="text-slate-400">Sin ejecuciones todavía.</li>}
          </ul>
        </section>
      </div>
      <p className="text-[11px] text-slate-400">Programador: GitHub Actions llama a {url || 'tu-app'}/api/jobs/tick cada 15 minutos; el motor solo actúa dentro del horario de arriba.</p>
    </div>
  );
}
