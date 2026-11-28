import { redirect } from 'next/navigation';
import LegalFooter from '@/components/LegalFooter';
import { getSessionProfile, ROLE_HOME } from '@/lib/auth';
import { getAgencySettings } from '@/lib/settings';
import { signIn, signOut } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Acceso del equipo' };

const MSG: Record<string, string> = {
  credenciales: 'Correo o contraseña incorrectos.',
  'sin-perfil': 'Tu usuario existe pero todavía no tiene perfil asignado. Pide al CEO que lo configure.',
};
const field = 'h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm outline-none focus:border-emerald-400';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const s = await getSessionProfile();
  if (s?.profile) redirect(ROLE_HOME[s.profile.role]);
  const settings = await getAgencySettings();

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-1 font-mono text-[10px] tracking-widest text-slate-500">AGENCY OS</div>
      <h1 className="mb-6 text-2xl font-semibold">Iniciar sesión</h1>
      {error && <p className="mb-4 rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{MSG[error] ?? 'No se pudo iniciar sesión.'}</p>}
      {s && !s.profile ? (
        <form action={signOut}>
          <button className="h-11 w-full rounded-lg border border-slate-700 text-sm">Cerrar sesión</button>
        </form>
      ) : (
        <form action={signIn} className="space-y-3">
          <input name="email" type="email" required autoComplete="email" placeholder="Correo electrónico" className={field} />
          <input name="password" type="password" required autoComplete="current-password" placeholder="Contraseña" className={field} />
          <button className="h-11 w-full rounded-lg bg-emerald-400 text-sm font-semibold text-black">Entrar</button>
        </form>
      )}
      <p className="mt-6 text-center text-[11px] text-slate-500">
        {settings.llc_name} es una sub-estructura independiente de distribución de seguros; no es la aseguradora.
      </p>
      <LegalFooter />
    </main>
  );
}
