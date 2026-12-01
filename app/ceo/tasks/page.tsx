import TasksPage from '@/components/TasksPage';
import { requireRole } from '@/lib/auth';
import { loadTasks, taskAssignees } from '@/lib/tasks';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb, profile } = await requireRole(['ceo']);
  const { ok, err } = await searchParams;
  const [tasks, assignees] = await Promise.all([loadTasks(sb), taskAssignees()]);
  return <TasksPage tasks={tasks} assignees={assignees} returnTo="/ceo/tasks" base="/ceo/crm" me={profile.id} isCeo={true} ok={ok} err={err} />;
}
