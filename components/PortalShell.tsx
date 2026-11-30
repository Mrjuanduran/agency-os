import { cookies } from 'next/headers';
import { signOut } from '@/app/login/actions';
import NavLinks from './NavLinks';
import NotifyCenter from './NotifyCenter';
import ThemeToggle from './ThemeToggle';
import type { Role } from '@/lib/auth';

const LABEL: Record<Role, string> = { ceo: 'CEO', agent: 'Agente', onboarding_specialist: 'Onboarding Specialist', candidate: 'Candidato' };
const NAV: Record<Role, [string, string][]> = {
  ceo: [['/ceo', 'Command Center'], ['/ceo/crm', 'CRM & Pipeline'], ['/ceo/round-robin', 'Round-Robin'], ['/ceo/onboarding', 'Onboarding'], ['/ceo/ai', 'Motor IA'], ['/ceo/settings', 'Configuración'], ['/ceo/users', 'Equipo y accesos']],
  agent: [['/agent', 'Mi pipeline']],
  onboarding_specialist: [['/onboarding', 'Cola de candidatos']],
  candidate: [['/candidate', 'Mi onboarding']],
};

export default async function PortalShell({ profile, children }: {
  profile: { role: Role; full_name: string; email: string }; children: React.ReactNode;
}) {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark';
  const alerts = profile.role !== 'candidate';
  return (
    <div id="portal-root" data-theme={theme} className="portal min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="mr-auto">
            <div className="font-mono text-[10px] tracking-widest text-slate-500">AGENCY OS</div>
            <div className="text-sm font-semibold">{profile.full_name}</div>
          </div>
          {alerts && <NotifyCenter />}
          <ThemeToggle initial={theme} />
          <span className="rounded-full bg-emerald-400/10 px-3 py-1 font-mono text-[11px] text-emerald-300">{LABEL[profile.role]}</span>
          <form action={signOut}><button className="h-9 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">Salir</button></form>
        </div>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><NavLinks items={NAV[profile.role]} /></div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
