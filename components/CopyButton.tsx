'use client';
import { useState } from 'react';

export default function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* sin permiso */ } }}
      className="h-8 rounded-md border border-slate-600 px-2.5 text-xs text-slate-100 hover:bg-slate-800">{ok ? '✓ Copiado' : label}</button>
  );
}
