'use client';
import { useState } from 'react';

export default function ThemeToggle({ initial }: { initial: 'dark' | 'light' }) {
  const [t, setT] = useState(initial);
  function flip() {
    const n = t === 'dark' ? 'light' : 'dark';
    setT(n);
    document.getElementById('portal-root')?.setAttribute('data-theme', n);
    document.cookie = `theme=${n};path=/;max-age=31536000;samesite=lax`;
  }
  return (
    <button type="button" onClick={flip} aria-label={t === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className="h-9 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">{t === 'dark' ? '☀️ Claro' : '🌙 Oscuro'}</button>
  );
}
