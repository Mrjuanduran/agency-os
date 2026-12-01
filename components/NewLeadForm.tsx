'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { createLead, type NewLeadState } from '@/app/actions/leads';
import { BUDGETS, PRIORITIES } from '@/lib/funnel';
import SubmitButton from './SubmitButton';

const field = 'mt-1.5 h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const label = 'block text-xs text-slate-300';
const check = 'flex items-start gap-3 text-sm text-slate-200';

export default function NewLeadForm({ back, agents }: { back: string; agents?: { id: string; label: string }[] }) {
  const [state, action] = useActionState<NewLeadState, FormData>(createLead, null);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={back} className="text-sm text-slate-400 hover:text-slate-200">← Volver al pipeline</Link>
      <h1 className="text-xl font-semibold">Nuevo lead</h1>
      {/* onReset: React 19 vacía el formulario tras la acción; se conserva lo escrito si hay un error */}
      <form action={action} onReset={(e) => e.preventDefault()} className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Nombre completo *<input name="full_name" required maxLength={120} className={field} /></label>
          <label className={label}>Correo *<input name="email" type="email" required maxLength={200} className={field} /></label>
          <label className={label}>Teléfono<input name="phone" type="tel" maxLength={40} className={field} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Estado<input name="state" maxLength={2} placeholder="IL" className={`${field} uppercase`} /></label>
            <label className={label}>Edad<input name="age" type="number" min="18" max="90" className={field} /></label>
          </div>
          <label className={label}>Tipo<select name="lead_type" className={field}><option value="client">Cliente IUL / LB</option><option value="recruitment">Reclutamiento</option></select></label>
          <label className={label}>Idioma<select name="language" className={field}><option value="es">Español</option><option value="en">Inglés</option></select></label>
          <label className={label}>Interés<select name="priority" className={field}><option value="">Sin indicar</option>{PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
          <label className={label}>Presupuesto mensual<select name="budget_range" className={field}><option value="">Sin indicar</option>{BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>
          {agents && <label className={`${label} sm:col-span-2`}>Agente<select name="agentId" className={field}><option value="">Reparto automático (solo clientes)</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>}
        </div>
        <label className={label}>¿De dónde salió y cómo autorizó que lo contactes? *<input name="origin" required maxLength={200} placeholder="Ej. Referido de Ana; me pidió por WhatsApp que le escriba" className={field} /></label>
        <label className={check}><input type="checkbox" name="email_consent" className="mt-0.5 h-5 w-5 accent-emerald-500" />Autorizó recibir correos</label>
        <label className={check}><input type="checkbox" name="phone_consent" className="mt-0.5 h-5 w-5 accent-emerald-500" />Autorizó llamadas o Zoom</label>
        <label className={check}><input type="checkbox" name="auto_follow" className="mt-0.5 h-5 w-5 accent-emerald-500" />Enviarle los seguimientos automáticos (requiere autorización de correos)</label>
        <label className={label}>Nota<textarea name="note" rows={3} maxLength={800} className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100" /></label>
        {state?.error && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{state.error} {state.dupHref && <Link href={state.dupHref} className="underline">Abrirlo</Link>}</p>}
        <SubmitButton className="h-11 w-full rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700">Guardar lead</SubmitButton>
      </form>
    </div>
  );
}
