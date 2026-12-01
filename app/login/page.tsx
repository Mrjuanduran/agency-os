import { redirect } from 'next/navigation';
import Brand from '@/components/Brand';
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
const field = 'mt-1.5 h-12 w-full border border-slate-600 bg-slate-950 px-3 text-base outline-none focus:border-accent';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const s = await getSessionProfile();
  if (s?.profile) redirect(ROLE_HOME[s.profile.role]);
  const settings = await getAgencySettings();

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10">
      <Brand className="text-3xl" />
      <div className="mt-8 border-t-[3px] border-gold bg-slate-900 p-5">
        <h1 className="title mb-5">Acceso del equipo</h1>
        {error && <p role="alert" className="mb-4 border border-red-900 bg-red-950 p-3 text-sm text-red-300">{MSG[error] ?? 'No se pudo iniciar sesión.'}</p>}
        {s && !s.profile ? (
          <form action={signOut}>
            <button className="h-12 w-full border border-slate-600 text-sm">Cerrar sesión</button>
          </form>
        ) : (
          <form action={signIn} className="space-y-4">
            <label className="block text-sm text-slate-300">Correo electrónico<input name="email" type="email" required autoComplete="email" className={field} /></label>
            <label className="block text-sm text-slate-300">Contraseña<input name="password" type="password" required autoComplete="current-password" className={field} /></label>
            <button className="btn-gold h-12 w-full">Entrar</button>
          </form>
        )}
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">
        {settings.llc_name} es una sub-estructura independiente de distribución de seguros; no es la aseguradora.
      </p>
      <LegalFooter />
    </main>
  );
}
