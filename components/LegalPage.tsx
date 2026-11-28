import Link from 'next/link';
import { LEGAL, fillLegal, type LegalKind } from '@/lib/legal';
import { getAgencySettings } from '@/lib/settings';
import LegalFooter from './LegalFooter';

export default async function LegalPage({ kind }: { kind: LegalKind }) {
  const s = await getAgencySettings();
  const { title, text } = LEGAL[kind];
  const paragraphs = fillLegal(text, s).split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ])/);
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <Link href="/" className="text-xs text-slate-400">← Volver</Link>
      <h1 className="my-4 text-2xl font-semibold">{title}</h1>
      <div className="space-y-3 text-sm leading-relaxed text-slate-300">
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <p className="mt-8 text-xs text-slate-500">{s.llc_name} · {s.business_address}</p>
      <LegalFooter />
    </main>
  );
}
