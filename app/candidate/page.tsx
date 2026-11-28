import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const { profile } = await requireRole(['candidate']);
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
      <h1 className="mb-2 text-lg font-semibold">Mi onboarding</h1>
      <p className="text-sm text-slate-300">Hola, {profile.full_name}. Tus pasos de onboarding (curso, licencia, E&O, W-9 y acuerdo) llegan en el bloque de onboarding.</p>
    </section>
  );
}
