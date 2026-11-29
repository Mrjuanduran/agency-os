import OnboardingQueue from '@/components/OnboardingQueue';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  return <OnboardingQueue sb={sb} base="/ceo/onboarding" sp={await searchParams} />;
}
