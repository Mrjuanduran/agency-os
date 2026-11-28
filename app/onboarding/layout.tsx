import PortalShell from '@/components/PortalShell';
import { requireRole } from '@/lib/auth';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole(['onboarding_specialist']);
  return <PortalShell profile={profile}>{children}</PortalShell>;
}
