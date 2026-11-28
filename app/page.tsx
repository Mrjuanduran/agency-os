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
    <main className="mx-auto max-w-md px-5 py-9">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6ee7b7]">
        Protección familiar · Sub-estructura independiente
      </p>
      <h1 className="mb-3 text-[28px] font-bold leading-tight text-[#f8fafc]">{headline}</h1>
      <p className="mb-5 text-base leading-relaxed text-[#cbd5e1]">
        Un agente licenciado te explicará las opciones en una llamada o Zoom, sin compromiso.
      </p>
      <ol className="mb-7 grid grid-cols-3 gap-2 text-center text-xs text-[#cbd5e1]">
        {['Completa el formulario (1 min)', 'Agenda tu llamada o Zoom', 'Revisa tus opciones con un agente'].map((t, i) => (
          <li key={t} className="rounded-lg border border-[#334155] bg-[#0f172a] px-2 py-2.5">
            <span className="mb-1 block text-sm font-bold text-[#6ee7b7]">{i + 1}</span>{t}
          </li>
        ))}
      </ol>
      <CaptureForm funnelSlug={SLUG} cta={cta} />
      <p className="mt-6 text-center text-xs leading-relaxed text-[#94a3b8]">
        {s.llc_name} es una sub-estructura independiente de distribución de seguros; no es la aseguradora.
        Todo producto está sujeto a underwriting y a los términos de la póliza.
      </p>
      <LegalFooter />
    </main>
  );
}
