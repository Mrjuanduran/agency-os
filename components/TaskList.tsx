import Link from 'next/link';
import { updateTask } from '@/app/actions/tasks';
import { fmtDate } from '@/lib/crm';
import { etToday } from '@/lib/kpi';
import type { Task } from '@/lib/tasks';
import SubmitButton from './SubmitButton';

const small = 'h-8 rounded-md border border-slate-600 px-2.5 text-xs text-slate-100 hover:bg-slate-800';
const etDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

export default function TaskList({ tasks, returnTo, base, me, isCeo, showLead = true }: {
  tasks: Task[]; returnTo: string; base: string; me: string; isCeo: boolean; showLead?: boolean;
}) {
  const now = Date.now(), today = etToday();
  const open = tasks.filter((t) => !t.done_at);
  const groups: [string, string, Task[]][] = [
    ['Vencidas', 'text-red-300', open.filter((t) => new Date(t.due_at).getTime() < now)],
    ['Hoy', 'text-amber-300', open.filter((t) => new Date(t.due_at).getTime() >= now && etDay(t.due_at) === today)],
    ['Próximas', 'text-slate-300', open.filter((t) => new Date(t.due_at).getTime() >= now && etDay(t.due_at) !== today)],
    ['Completadas', 'text-slate-400', tasks.filter((t) => t.done_at)],
  ];
  if (!tasks.length) return <p className="text-sm text-slate-400">No hay tareas.</p>;
  return (
    <div className="space-y-4">
      {groups.filter(([, , list]) => list.length).map(([name, tone, list]) => (
        <div key={name}>
          <h3 className={`mb-2 text-xs font-semibold uppercase tracking-wider ${tone}`}>{name} · {list.length}</h3>
          <ul className="space-y-2">
            {list.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 p-3">
                <div className="min-w-0 flex-1 basis-52">
                  <div className={`break-words text-sm ${t.done_at ? 'text-slate-400 line-through' : 'text-slate-100'}`}>{t.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {fmtDate(t.due_at)} ET · {t.assigned_to === me ? 'Tú' : t.assignee}
                    {showLead && t.lead_id && t.lead_name && <> · <Link href={`${base}/${t.lead_id}`} className="text-emerald-300 hover:underline">{t.lead_name}</Link></>}
                  </div>
                </div>
                <form action={updateTask} className="flex gap-1.5">
                  <input type="hidden" name="taskId" value={t.id} /><input type="hidden" name="returnTo" value={returnTo} />
                  <SubmitButton name="op" value={t.done_at ? 'reopen' : 'done'} pending="…" className={small}>{t.done_at ? 'Reabrir' : 'Hecha'}</SubmitButton>
                  {(isCeo || t.created_by === me) && <SubmitButton name="op" value="delete" pending="…" className={`${small} text-slate-400`}>Borrar</SubmitButton>}
                </form>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
