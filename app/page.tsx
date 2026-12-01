import Brand from '@/components/Brand';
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
    if (data) { headline = data.headline || headline; cta = data.cta || cta; }
  } catch { /* usa los textos por defecto */ }

  return (
    <main className="mx-auto max-w-6xl px-5 pb-12">
      <header className="border-b border-slate-800 py-5"><Brand /></header>
      <div className="grid items-start gap-10 pt-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-16 lg:pt-14">
        <div>
          <h1 className="text-balance font-display text-4xl font-black uppercase leading-[0.96] tracking-[-0.04em] sm:text-5xl lg:text-6xl">{headline}</h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300">
            Un agente licenciado te explicará las opciones en una llamada o Zoom, sin compromiso.
          </p>
          <ol className="mt-8 border-t-[3px] border-slate-100">
            {['Completa el formulario (1 min)', 'Agenda tu llamada o Zoom', 'Revisa tus opciones con un agente'].map((t, i) => (
              <li key={t} className="flex items-baseline gap-4 border-b border-slate-800 py-4">
                <span className="font-display text-2xl font-black italic text-accent">{i + 1}</span>
                <span className="font-display text-lg font-extrabold tracking-tight">{t}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="border-t-[3px] border-gold bg-slate-900 p-5 sm:p-6">
          <CaptureForm funnelSlug={SLUG} cta={cta} />
        </div>
      </div>
      <p className="mt-10 max-w-2xl text-xs leading-relaxed text-slate-400">
        {s.llc_name} es una sub-estructura independiente de distribución de seguros; no es la aseguradora.
        Todo producto está sujeto a underwriting y a los términos de la póliza.
      </p>
      <LegalFooter />
    </main>
  );
}
