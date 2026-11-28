import CaptureForm from '@/components/CaptureForm';
import LegalFooter from '@/components/LegalFooter';
import { getAgencySettings } from '@/lib/settings';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const revalidate = 300;
const SLUG = 'iul-consulta';

export default async function Home() {
  const s = await getAgencySettings();
  let headline = '¿Y si tu seguro de vida también te protegiera en vida?';
  let cta = 'Solicitar consulta gratuita';
  try {
    const { data } = await supabaseAdmin().from('funnels').select('headline,cta').eq('slug', SLUG).eq('active', true).maybeSingle();
    if (data) { headline = (data as any).headline || headline; cta = (data as any).cta || cta; }
  } catch { /* usa los textos por defecto */ }

  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <h1 className="mb-2 text-2xl font-semibold leading-tight">{headline}</h1>
      <p className="mb-6 text-sm text-slate-400">Un agente licenciado te explicará las opciones en una llamada o Zoom, sin compromiso.</p>
      <CaptureForm funnelSlug={SLUG} cta={cta} />
      <p className="mt-6 text-center text-[11px] text-slate-500">{s.llc_name} es una sub-estructura independiente de distribución de seguros; no es la aseguradora. Todo producto está sujeto a underwriting y a los términos de la póliza.</p>
      <LegalFooter />
    </main>
  );
}
