import Link from 'next/link';

export default function LegalFooter() {
  return (
    <div className="mt-8 flex justify-center gap-4 text-xs text-[#cbd5e1]">
      <Link href="/privacy" className="underline">Privacidad</Link>
      <Link href="/terms" className="underline">Términos</Link>
      <Link href="/disclosures" className="underline">Divulgaciones</Link>
      <Link href="/login" className="underline">Acceso del equipo</Link>
    </div>
  );
}
