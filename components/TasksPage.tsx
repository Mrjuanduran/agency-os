import TaskForm from './TaskForm';
import TaskList from './TaskList';
import type { Task } from '@/lib/tasks';

export default function TasksPage({ tasks, returnTo, base, me, isCeo, assignees, ok, err }: {
  tasks: Task[]; returnTo: string; base: string; me: string; isCeo: boolean; assignees?: { id: string; label: string }[]; ok?: string; err?: string;
}) {
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Tareas</h1>
      {ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{ok}</p>}
      {err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{err}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Nueva tarea</h2>
          <TaskForm key={tasks.length} returnTo={returnTo} assignees={assignees} />
          <p className="mt-2 text-xs text-slate-400">Al llegar la hora, la persona asignada recibe un aviso en la app y un correo. Para ligar una tarea a un lead, créala desde su ficha.</p>
        </section>
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-3">
          <TaskList tasks={tasks} returnTo={returnTo} base={base} me={me} isCeo={isCeo} />
        </section>
      </div>
    </div>
  );
}
