import { cookies } from 'next/headers';
import Link from 'next/link';
import Brand from './Brand';
import { signOut } from '@/app/login/actions';
import NavLinks from './NavLinks';
import NotifyCenter from './NotifyCenter';
import ThemeToggle from './ThemeToggle';
import type { Role } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { etMidnightIso, etToday } from '@/lib/kpi';

const LABEL: Record<Role, string> = { ceo: 'CEO', agent: 'Agente', onboarding_specialist: 'Contratación', candidate: 'Candidato' };
const NAV: Record<Role, [string, string][]> = {
  ceo: [['/ceo', 'Resumen'], ['/ceo/crm', 'Pipeline'], ['/ceo/tasks', 'Tareas'], ['/ceo/round-robin', 'Reparto'], ['/ceo/onboarding', 'Candidatos'], ['/ceo/ai', 'Asistente IA'], ['/ceo/settings', 'Configuración'], ['/ceo/users', 'Equipo']],
  agent: [['/agent', 'Pipeline'], ['/agent/tasks', 'Tareas']],
  onboarding_specialist: [['/onboarding', 'Candidatos']],
  candidate: [['/candidate', 'Mi contratación']],
};
const HOME: Record<Role, string> = { ceo: '/ceo', agent: '/agent', onboarding_specialist: '/onboarding', candidate: '/candidate' };

export default async function PortalShell({ profile, children }: {
  profile: { id: string; role: Role; full_name: string; email: string }; children: React.ReactNode;
}) {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark';
  const alerts = profile.role !== 'candidate';
  // Tareas vencidas o para hoy (hora ET)
  let pending = 0;
  if (profile.role === 'ceo' || profile.role === 'agent') {
    const endOfDay = new Date(new Date(etMidnightIso(etToday())).getTime() + 864e5).toISOString();
    const { count } = await supabaseAdmin().from('lead_tasks').select('id', { count: 'exact', head: true }).eq('assigned_to', profile.id).is('done_at', null).lt('due_at', endOfDay);
    pending = count ?? 0;
  }
  return (
    <div id="portal-root" data-theme={theme} className="portal min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 pb-1 pt-3 sm:px-6 lg:px-8">
          <div className="mr-auto min-w-0">
            <Link href={HOME[profile.role]}><Brand className="text-lg sm:text-xl" /></Link>
            <div className="mt-1 truncate text-xs text-slate-400">{profile.full_name}, {LABEL[profile.role]}</div>
          </div>
          {alerts && <NotifyCenter />}
          <ThemeToggle initial={theme} />
          <form action={signOut}><button className="h-9 border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">Salir</button></form>
        </div>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><NavLinks items={NAV[profile.role]} badges={pending ? { [`/${profile.role}/tasks`]: pending } : {}} /></div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
