import Link from 'next/link';
import { STAGES, STAGE_DOT, TYPE_LABEL, fmtDate } from '@/lib/crm';
import { addNote, changeStage, markReplied, reassignLead, revealPhone, sendLeadMessage } from '@/app/actions/crm';
import ScoreBadge from './ScoreBadge';
import CopyButton from './CopyButton';
import TaskForm from './TaskForm';
import TaskList from './TaskList';
import type { Task } from '@/lib/tasks';

const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const btn = 'btn-gold h-10 px-4';
const card = 'rounded-xl border border-slate-800 bg-slate-900 p-4';
const SENDER: Record<string, [string, string]> = {
  ai: ['IA · correo', 'border-slate-700 bg-slate-800/60'], lead: ['Lead', 'border-slate-300 bg-slate-800'],
  agent: ['Equipo', 'border-accent/40 bg-accent/10'], system: ['Sistema', 'border-slate-800 bg-slate-950'],
};

export default function LeadDetail({ lead, messages, base, agents, canReassign, ok, err, isCeo, contact, dup, tasks, me, assignees }: {
  lead: any; messages: any[]; base: string; agents?: { id: string; label: string }[]; canReassign: boolean; ok?: string; err?: string;
  isCeo: boolean; contact: { email?: string | null; phone?: string | null; hasPhone: boolean }; dup?: { id: string; full_name: string } | null;
  tasks: Task[]; me: string; assignees?: { id: string; label: string }[];
}) {
  const returnTo = `${base}/${lead.id}`;
  const q = lead.qualification_data ?? {};
  const en = q.language === 'en';
  const first = lead.full_name.split(' ')[0];
  const rows: [string, string][] = [
    ['Estado', lead.state || '—'], ['Edad', lead.age ? String(lead.age) : '—'], ['Interés', q.priority_label || '—'],
    ['Presupuesto', q.budget_label || '—'], ['Idioma', en ? 'Inglés' : 'Español'], ['Creado (ET)', fmtDate(lead.created_at)],
  ];
  const canMail = lead.email_consent && !lead.unsubscribed;
  const breakdown: { label: string; points: number }[] = lead.score_breakdown ?? [];
  return (
    <div className="space-y-4">
      <Link href={base.replace(/\/leads$/, '')} className="text-sm text-slate-400 hover:text-slate-200">← Volver al pipeline</Link>
      {ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{ok}</p>}
      {err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{err}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="title">{lead.full_name}</h1>
        <span className="bg-slate-800 px-2.5 py-1 font-mono text-xs text-slate-200">{TYPE_LABEL[lead.lead_type]}</span>
        <ScoreBadge label={lead.score_label} score={lead.score} />
        {lead.unsubscribed && <span className="bg-red-500/15 px-2.5 py-1 text-xs text-red-300">Se dio de baja: no se le puede escribir</span>}
      </div>
      {dup && <p className="rounded-lg border border-amber-700 bg-amber-950 p-3 text-sm text-amber-200">Posible duplicado de {isCeo || base.startsWith('/agent') ? <Link href={`${base}/${dup.id}`} className="underline">{dup.full_name}</Link> : dup.full_name}. Se asignó al mismo agente para no repartirlo dos veces.</p>}

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="contents lg:col-span-2 lg:block lg:space-y-4">
          <section className={`${card} order-6 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Datos del lead</h2>
            <dl className="space-y-2 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-slate-400">{k}</dt><dd className="break-words text-right text-slate-100">{v}</dd></div>)}</dl>
          </section>

          <section id="contacto" className={`${card} order-2 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Contacto</h2>
            <div className="space-y-3 text-sm">
              <div>
                <div className="text-xs text-slate-400">Correo · {lead.email_consent ? 'autorizado' : 'no autorizado'}</div>
                {isCeo ? (
                  <div className="mt-1 flex items-center justify-between gap-2"><span className="truncate text-slate-100">{contact.email ?? '—'}</span>{contact.email && <CopyButton text={contact.email} />}</div>
                ) : <div className="mt-1 text-slate-300">Oculto por seguridad. Usa “Redactar correo”: sale desde la agencia y queda en el historial.</div>}
              </div>
              <div>
                <div className="text-xs text-slate-400">Teléfono · llamada o Zoom {lead.tcpa_consent ? 'autorizada' : 'no autorizada'}</div>
                {!contact.hasPhone ? <div className="mt-1 text-slate-300">No dejó teléfono.</div> : contact.phone ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2"><a href={`tel:${contact.phone}`} className="font-mono text-slate-100 underline">{contact.phone}</a><CopyButton text={contact.phone} />{!isCeo && <span className="text-xs text-slate-400">visible 10 min</span>}</div>
                ) : (
                  <div className="mt-1 space-y-2">
                    <div className="font-mono text-slate-300">(•••) •••-••••</div>
                    {lead.tcpa_consent ? (
                      <form action={revealPhone}><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} /><button className="h-9 rounded-md border border-slate-600 px-3 text-xs text-slate-100 hover:bg-slate-800">Mostrar teléfono</button><span className="ml-2 text-xs text-slate-400">queda registrado quién lo vio</span></form>
                    ) : <div className="text-xs text-amber-300">No autorizó llamadas ni Zoom: contáctalo por correo.</div>}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className={`${card} order-7 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Calificación</h2>
            {lead.score != null ? (
              <>
                <div className="mb-2 flex items-center gap-2"><span className="font-mono text-2xl font-semibold">{lead.score}</span><span className="text-xs text-slate-400">/ 100</span><ScoreBadge label={lead.score_label} /></div>
                <ul className="space-y-1 text-xs">{breakdown.map((b, i) => <li key={i} className="flex justify-between gap-3 border-t border-slate-800 pt-1"><span className="text-slate-300">{b.label}</span><span className={`font-mono ${b.points < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{b.points > 0 ? '+' : ''}{b.points}</span></li>)}</ul>
              </>
            ) : <p className="text-xs text-slate-400">Sin calificar. El CEO puede recalcularla en Configuración.</p>}
          </section>

          <section className={`${card} order-3 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Etapa</h2>
            <form action={changeStage} className="space-y-3">
              <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} />
              <div className="grid grid-cols-2 gap-2">
                {STAGES.map((s) => (
                  <button key={s} name="stage" value={s} className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-left text-xs ${lead.stage === s ? 'border-gold bg-gold font-semibold text-ink' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    <i className={`h-2 w-2 shrink-0 rounded-full ${lead.stage === s ? 'bg-ink' : STAGE_DOT[s]}`} />{s}
                  </button>
                ))}
              </div>
              {lead.lead_type === 'client' && (
                <label className="block text-xs text-slate-300">Prima anualizada (AP) en USD. Con ella, “Aplicación Enviada” entra al pipeline de underwriting y “Póliza Emitida” (obligatoria) suma a KPIs y overrides
                  <input name="annualized_premium" type="number" min="0" step="0.01" defaultValue={Number(lead.annualized_premium) || ''} placeholder="Ej. 6000" className={`${field} mt-1.5`} /></label>
              )}
            </form>
          </section>

          {canReassign && (
            <section className={`${card} order-8 lg:order-none`}>
              <h2 className="mb-3 text-sm font-semibold">Agente asignado</h2>
              <form action={reassignLead} className="flex gap-2">
                <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} />
                <select name="agentId" defaultValue={lead.assigned_agent_id ?? ''} className={field}><option value="">Sin asignar</option>{(agents ?? []).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
                <button className={`${btn} shrink-0`}>Guardar</button>
              </form>
            </section>
          )}
        </div>

        <div className="contents lg:col-span-3 lg:block lg:space-y-4">
          {lead.scheduled_at && (
            <section className={`${card} order-1 lg:order-none border-gold`}>
              <h2 className="mb-1 text-sm font-semibold">Cita</h2>
              <p className="text-sm text-slate-100">{fmtDate(lead.scheduled_at)} ET</p>
              {/^https:\/\//i.test(lead.zoom_link ?? '') && <a href={lead.zoom_link} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-accent underline">Abrir la videollamada</a>}
            </section>
          )}

          <section id="tareas" className={`${card} order-4 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Tareas y recordatorios</h2>
            <div className="space-y-4">
              <TaskForm key={tasks.length} returnTo={returnTo} leadId={lead.id} assignees={assignees} />
              {!!tasks.length && <TaskList tasks={tasks} returnTo={returnTo} base={base} me={me} isCeo={isCeo} showLead={false} />}
            </div>
          </section>

          <section id="correo" className={`${card} order-5 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Redactar correo</h2>
            {canMail ? (
              <form action={sendLeadMessage} className="space-y-2">
                <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} />
                <input name="subject" required maxLength={150} defaultValue={en ? `Following up on your request, ${first}` : `Seguimiento de tu consulta, ${first}`} className={field} aria-label="Asunto" />
                <textarea name="body" required rows={6} maxLength={4000} defaultValue={en ? `Hi ${first},\n\n` : `Hola ${first},\n\n`} className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100" aria-label="Mensaje" />
                <p className="text-xs text-slate-400">Sale desde la agencia con el pie legal y el enlace de baja. Las respuestas llegan a tu correo. No incluyas SSN, tarjetas ni datos médicos.</p>
                <button className={btn}>Enviar correo</button>
              </form>
            ) : <p className="text-sm text-slate-300">{lead.unsubscribed ? 'Este lead se dio de baja: no se le pueden enviar correos.' : 'Este lead no autorizó recibir correos.'}</p>}
          </section>

          <section className={`${card} order-9 lg:order-none`}>
            <h2 className="mb-3 text-sm font-semibold">Conversación e historial</h2>
            <div className="mb-4 space-y-2">
              {messages.map((m) => {
                const [name, cls] = SENDER[m.sender_type] ?? SENDER.system;
                return (
                  <div key={m.id} className={`rounded-lg border p-3 text-sm ${cls}`}>
                    <div className="mb-1 flex justify-between gap-3 font-mono text-[11px] text-slate-400"><span>{name}{m.channel === 'email' ? ' · email' : ''}</span><span>{fmtDate(m.created_at)}</span></div>
                    {m.subject && <div className="mb-1 font-semibold text-slate-100">{m.subject}</div>}
                    <div className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-slate-200">{m.body}</div>
                  </div>
                );
              })}
              {!messages.length && <p className="text-sm text-slate-400">Sin mensajes todavía.</p>}
            </div>
            <form action={markReplied} className="mb-4 flex flex-wrap items-center gap-2">
              <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} />
              <button className="h-9 rounded-md border border-slate-600 px-3 text-xs text-slate-100 hover:bg-slate-800">El lead respondió</button>
              <span className="text-xs text-slate-400">detiene los seguimientos automáticos</span>
            </form>
            <form action={addNote} className="space-y-2">
              <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="returnTo" value={returnTo} />
              <textarea name="body" required rows={3} maxLength={2000} placeholder="Nota interna (no incluyas SSN, tarjetas ni datos médicos)" className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 placeholder:text-slate-400" />
              <button className={btn}>Guardar nota</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
