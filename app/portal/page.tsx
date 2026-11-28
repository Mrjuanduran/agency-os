import { redirect } from 'next/navigation';
import { getSessionProfile, ROLE_HOME } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Portal() {
  const s = await getSessionProfile();
  if (!s) redirect('/login');
  if (!s.profile) redirect('/login?error=sin-perfil');
  redirect(ROLE_HOME[s.profile.role]);
}
