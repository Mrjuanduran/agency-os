import 'server-only';
import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

export type Role = 'ceo' | 'agent' | 'onboarding_specialist' | 'candidate';
export type Profile = { id: string; role: Role; full_name: string; email: string };

export const ROLE_HOME: Record<Role, string> = {
  ceo: '/ceo',
  agent: '/agent',
  onboarding_specialist: '/onboarding',
  candidate: '/candidate',
};

export async function getSessionProfile() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const user = data?.user;
  if (!user) return null;
  const { data: profile } = await sb
    .from('profiles').select('id,role,full_name,email').eq('id', user.id).maybeSingle();
  return { sb, user, profile: (profile ?? null) as Profile | null };
}

/** Exige sesión y rol. Si el rol no corresponde, manda al usuario a SU vista. */
export async function requireRole(allowed: Role[]) {
  const s = await getSessionProfile();
  if (!s) redirect('/login');
  if (!s.profile) redirect('/login?error=sin-perfil');
  if (!allowed.includes(s.profile.role)) redirect(ROLE_HOME[s.profile.role]);
  return { sb: s.sb, user: s.user, profile: s.profile };
}
