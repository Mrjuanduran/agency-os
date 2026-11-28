import Link from 'next/link';
import { STAGES, STAGE_DOT, TYPE_LABEL, LEAD_COLS, fmtDate } from '@/lib/crm';
import { addNote, changeStage, reassignLead } from '@/app/actions/crm';

void LEAD_COLS;
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const SENDER: Record<string, [string, string]> = {
  ai: ['IA · correo', 'border-sky-500/40 bg-sky-500/10'],
  lead: ['Lead', 'border-slate-600 bg-slate-800/60'],
  agent: ['Equipo', 'border-emerald-500/40 bg-emerald-500/10'],
  system: ['Sistema', 'border-slate-700 bg-slate-900'],
};

export default function LeadDetail({ lead, messages, base, agents, canReassign, ok, err }: {
  lead: any; messages: any[]; base: string; agents?: { id: string; label: string }[];
  canReassign: boolean; ok?: string; err?: string;
}) {
  const returnTo = `${base}/${lead.id}`;
  const q = lead.qualification_data ?? {};
  const rows: [string, string][] = [
    ['Correo', lead.email], ['Teléfono', lead.phone || '—'], ['Estado', lead.state || '—'],
    ['Edad', lead.age ? String(lead.age) : '—'], ['Interés', q.priority_label || '—'], ['Presupuesto', q.budget_label || '—'],
    ['Creado (ET)', fmtDate(lead.created_at)], ['Consentimiento', `correo ${lead.email_consent ? '✓' : '✗'} · llamada/Zoom ${lead.tcpa_consent ? '✓' : '✗'}`],
  ];
  return (
    <div className="space-y-4">
      <Link href={base.replace(/\/leads$/, '')} className="text-sm text-slate-400 hover:text-slate-200">← Volver al pipeline</Link>
      {ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{ok}</p>}
      {err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{err}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{lead.full_name}</h1>
        <span className="rounded-full bg-slate-800 px-2.5 py-1 font-mono text-[11px] text-slate-200">{TYPE_LABEL[lead.lead_type]}</span>
        {lead.unsubscribed && <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] text-red-300">Se dio de baja: no se envían correos automáticos</span>}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h2 className="mb-3 text-sm font-semibold">Datos del lead</h2>
            <dl className="space-y-2 text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-slate-400">{k}</dt><dd className="break-words text-right text-slate-100">{v}</dd></div>
              ))}
            </dl>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h2 className="mb-3 text-sm font-semibold">Etapa</h2>
            <form action={changeStage} className="space-y-3">
              <input type="hidden" name="leadId" value={lead.id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <div className="grid grid-cols-2 gap-2">
                {STAGES.map((s) => (
                  <button key={s} name="stage" value={s}
                    className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-left text-xs ${lead.stage === s ? 'border-emerald-400 bg-emerald-400/10 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    <i className={`h-2 w-2 shrink-0 rounded-full ${STAGE_DOT[s]}`} />{s}
                  </button>
                ))}
              </div>
              {lead.lead_type === 'client' && (
                <label className="block text-xs text-slate-300">Prima anualizada (AP) en USD. Con ella, “Aplicación Enviada” entra al pipeline de underwriting y “Póliza Emitida” (obligatoria) suma a KPIs y overrides
                  <input name="annualized_premium" type="number" min="0" step="0.01" defaultValue={Number(lead.annualized_premium) || ''} placeholder="Ej. 6000" className={`${field} mt-1.5`} />
                </label>
              )}
            </form>
          </section>

          {canReassign && (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h2 className="mb-3 text-sm font-semibold">Agente asignado</h2>
              <form action={reassignLead} className="flex gap-2">
                <input type="hidden" name="leadId" value={lead.id} />
                <input type="hidden" name="returnTo" value={returnTo} />
                <select name="agentId" defaultValue={lead.assigned_agent_id ?? ''} className={field}>
                  <option value="">Sin asignar</option>
                  {(agents ?? []).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
                <button className="h-10 shrink-0 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Guardar</button>
              </form>
            </section>
          )}
        </div>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-3">
          <h2 className="mb-3 text-sm font-semibold">Conversación e historial</h2>
          <div className="mb-4 space-y-2">
            {messages.map((m) => {
              const [name, cls] = SENDER[m.sender_type] ?? SENDER.system;
              return (
                <div key={m.id} className={`rounded-lg border p-3 text-sm ${cls}`}>
                  <div className="mb-1 flex justify-between gap-3 font-mono text-[10px] text-slate-400"><span>{name}{m.channel === 'email' ? ' · email' : ''}</span><span>{fmtDate(m.created_at)}</span></div>
                  {m.subject && <div className="mb-1 font-semibold text-slate-100">{m.subject}</div>}
                  <div className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-slate-200">{m.body}</div>
                </div>
              );
            })}
            {!messages.length && <p className="text-sm text-slate-400">Sin mensajes todavía.</p>}
          </div>
          <form action={addNote} className="space-y-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <input type="hidden" name="returnTo" value={returnTo} />
            <textarea name="body" required rows={3} maxLength={2000} placeholder="Escribe una nota interna (no incluyas SSN, tarjetas ni datos médicos)" className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 placeholder:text-slate-400" />
            <button className="h-10 rounded-lg border border-emerald-500 bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Guardar nota</button>
          </form>
        </section>
      </div>
    </div>
  );
}
