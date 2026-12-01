import Link from 'next/link';
import { LEGAL, fillLegal, type LegalKind } from '@/lib/legal';
import { getAgencySettings } from '@/lib/settings';
import LegalFooter from './LegalFooter';
import Brand from './Brand';

export default async function LegalPage({ kind }: { kind: LegalKind }) {
  const s = await getAgencySettings();
  const { title, text } = LEGAL[kind];
  const paragraphs = fillLegal(text, s).split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ])/);
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <div className="mb-8 flex items-center justify-between gap-4 border-b border-slate-800 pb-4"><Brand /><Link href="/" className="text-xs text-slate-400 underline">Volver</Link></div>
      <h1 className="title mb-5 border-t-[3px] border-gold pt-4">{title}</h1>
      <div className="space-y-3 text-sm leading-relaxed text-slate-300">
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <p className="mt-8 text-xs text-slate-500">{s.llc_name} · {s.business_address}</p>
      <LegalFooter />
    </main>
  );
}
