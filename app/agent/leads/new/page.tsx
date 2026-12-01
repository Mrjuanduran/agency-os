import NewLeadForm from '@/components/NewLeadForm';
import { requireRole } from '@/lib/auth';

export default async function Page() {
  await requireRole(['agent']);
  return <NewLeadForm back="/agent" />;
}
