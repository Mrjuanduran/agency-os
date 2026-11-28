import { requireRole } from '@/lib/auth';
import { createUser } from './actions';

export const dynamic = 'force-dynamic';

const ROLE: Record<string, string> = { ceo: 'CEO', agent: 'Agente', onboarding_specialist: 'Onboarding Specialist', candidate: 'Candidato' };
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm outline-none focus:border-emerald-400';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  const { ok, err } = await searchParams;
  const { data: users } = await sb.from('profiles').select('id,full_name,email,role,created_at').order('created_at');

  return (
    <div className="grid items-start gap-6 lg:grid-cols-5">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-3">
        <h2 className="mb-3 text-sm font-semibold">Usuarios con acceso</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
              {['Nombre', 'Correo', 'Rol'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {(users ?? []).map((u: any) => (
                <tr key={u.id} className="border-t border-slate-800">
                  <td className="py-3 pr-3 font-medium">{u.full_name}</td>
                  <td className="py-3 pr-3 text-xs text-slate-400">{u.email}</td>
                  <td className="py-3 text-xs">{ROLE[u.role] ?? u.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 lg:col-span-2">
        <h2 className="mb-3 text-sm font-semibold">Crear acceso</h2>
        {ok && <p className="mb-3 rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">Usuario creado. Comparte la contraseña temporal por un canal seguro.</p>}
        {err && <p className="mb-3 rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{err}</p>}
        <form action={createUser} className="space-y-3">
          <input name="full_name" required placeholder="Nombre completo" className={field} />
          <input name="email" type="email" required placeholder="Correo" className={field} />
          <input name="password" type="text" required minLength={10} placeholder="Contraseña temporal (10+ caracteres)" className={field} />
          <select name="role" className={field} defaultValue="agent">
            <option value="agent">Agente</option>
            <option value="onboarding_specialist">Onboarding Specialist</option>
            <option value="candidate">Candidato</option>
          </select>
          <fieldset className="space-y-3 rounded-lg border border-slate-800 p-3">
            <legend className="px-1 text-[11px] text-slate-400">Solo agentes (para recibir leads necesita licencia vigente)</legend>
            <input name="npn" placeholder="NPN" className={field} />
            <div className="grid grid-cols-2 gap-3">
              <input name="license_state" maxLength={2} placeholder="Estado (FL)" className={field} />
              <input name="license_expiration" type="date" className={field} />
            </div>
          </fieldset>
          <select name="track" className={field} defaultValue="unlicensed">
            <option value="unlicensed">Candidato: sin licencia</option>
            <option value="licensed">Candidato: con licencia</option>
          </select>
          <button className="h-10 w-full rounded-lg bg-emerald-400 text-sm font-semibold text-black">Crear usuario</button>
        </form>
      </section>
    </div>
  );
}
