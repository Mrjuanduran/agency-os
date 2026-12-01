'use client';
import { useState } from 'react';
import { createTask } from '@/app/actions/tasks';
import SubmitButton from './SubmitButton';

const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const quick = 'h-8 rounded-md border border-slate-600 px-2.5 text-xs text-slate-200 hover:bg-slate-800';
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); // formato de datetime-local
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(9, 0, 0, 0); return d; };

export default function TaskForm({ returnTo, leadId, assignees }: { returnTo: string; leadId?: string; assignees?: { id: string; label: string }[] }) {
  const [due, setDue] = useState('');
  const iso = due && !Number.isNaN(new Date(due).getTime()) ? new Date(due).toISOString() : '';
  return (
    <form action={createTask} className="space-y-2">
      <input type="hidden" name="returnTo" value={returnTo} />
      {leadId && <input type="hidden" name="leadId" value={leadId} />}
      <input type="hidden" name="due_iso" value={iso} />
      <input name="title" required maxLength={200} placeholder="¿Qué hay que hacer? Ej. Llamar para revisar opciones" aria-label="Tarea" className={field} />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={quick} onClick={() => setDue(local(new Date(Date.now() + 3600e3)))}>En 1 hora</button>
        <button type="button" className={quick} onClick={() => setDue(local(inDays(1)))}>Mañana 9:00</button>
        <button type="button" className={quick} onClick={() => setDue(local(inDays(3)))}>En 3 días</button>
        <button type="button" className={quick} onClick={() => setDue(local(inDays(7)))}>En 1 semana</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="datetime-local" required value={due} onChange={(e) => setDue(e.target.value)} aria-label="Fecha y hora (tu hora local)" className={field} />
        {assignees && (
          <select name="assignee" className={field} aria-label="Asignar a">
            <option value="">{leadId ? 'Al agente del lead (o a mí)' : 'Para mí'}</option>
            {assignees.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        )}
      </div>
      <SubmitButton className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Crear tarea</SubmitButton>
    </form>
  );
}
