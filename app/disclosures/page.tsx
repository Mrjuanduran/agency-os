import LegalPage from '@/components/LegalPage';

export const revalidate = 300;
export const metadata = { title: 'Divulgaciones' };

export default function Page() {
  return <LegalPage kind="disclosures" />;
}
