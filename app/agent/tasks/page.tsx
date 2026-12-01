import TasksPage from '@/components/TasksPage';
import { requireRole } from '@/lib/auth';
import { loadTasks } from '@/lib/tasks';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb, profile } = await requireRole(['agent']);
  const { ok, err } = await searchParams;
  const tasks = await loadTasks(sb);
  return <TasksPage tasks={tasks} returnTo="/agent/tasks" base="/agent/leads" me={profile.id} isCeo={false} ok={ok} err={err} />;
}
