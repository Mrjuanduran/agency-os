import NewLeadForm from '@/components/NewLeadForm';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const { sb } = await requireRole(['ceo']);
  const { data } = await sb.from('agents').select('id,npn,status,profiles(full_name)').eq('status', 'active');
  const agents = (data ?? []).map((a: any) => ({ id: a.id as string, label: (a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`) as string }));
  return <NewLeadForm back="/ceo/crm" agents={agents} />;
}
