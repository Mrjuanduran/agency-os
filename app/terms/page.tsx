import LegalPage from '@/components/LegalPage';

export const revalidate = 300;
export const metadata = { title: 'Términos de Uso' };

export default function Page() {
  return <LegalPage kind="terms" />;
}
