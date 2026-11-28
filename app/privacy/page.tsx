import LegalPage from '@/components/LegalPage';

export const revalidate = 300;
export const metadata = { title: 'Política de Privacidad' };

export default function Page() {
  return <LegalPage kind="privacy" />;
}
