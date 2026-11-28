'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

const ROLES = ['agent', 'onboarding_specialist', 'candidate'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const s = (v: FormDataEntryValue | null, max = 200) => String(v ?? '').trim().slice(0, max);

export async function createUser(formData: FormData) {
  await requireRole(['ceo']); // solo el CEO puede crear accesos
  const email = s(formData.get('email')).toLowerCase();
  const full_name = s(formData.get('full_name'), 120);
  const role = s(formData.get('role'));
  const password = String(formData.get('password') ?? '');
  const track = s(formData.get('track')) === 'licensed' ? 'licensed' : 'unlicensed';

  if (!EMAIL_RE.test(email) || !full_name || !ROLES.includes(role) || password.length < 10) {
    redirect('/ceo/users?err=' + encodeURIComponent('Revisa los datos: correo válido, nombre, rol y contraseña de 10+ caracteres.'));
  }
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name },
  });
  if (error || !data?.user) redirect('/ceo/users?err=' + encodeURIComponent(error?.message ?? 'No se pudo crear el usuario.'));

  const id = data.user.id;
  await admin.from('profiles').upsert({ id, email, full_name, role }, { onConflict: 'id' });
  if (role === 'agent') {
    const { data: st } = await admin.from('agency_settings').select('default_agent_comp_level').eq('id', 1).maybeSingle();
    await admin.from('agents').insert({
      profile_id: id,
      comp_level: st?.default_agent_comp_level ?? 75,
      npn: s(formData.get('npn'), 20) || null,
      license_state: s(formData.get('license_state'), 2).toUpperCase() || null,
      license_expiration: s(formData.get('license_expiration'), 10) || null,
    });
  }
  if (role === 'candidate') await admin.from('candidates').insert({ profile_id: id, track });

  revalidatePath('/ceo/users');
  redirect('/ceo/users?ok=1');
}
