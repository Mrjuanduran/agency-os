'use client';
import { useState } from 'react';
import { CONSENT_VERSION, EMAIL_CONSENT_TEXT, PHONE_CONSENT_TEXT } from '@/lib/consent';

const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm';

export default function CaptureForm({ funnelSlug, cta }: { funnelSlug: string; cta: string }) {
  const [status, setStatus] = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');
  const [msg, setMsg] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setStatus('sending');
    try {
      const res = await fetch('/api/leads/capture', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          funnel_slug: funnelSlug,
          full_name: f.get('full_name'), email: f.get('email'), phone: f.get('phone'),
          state: f.get('state'), age: f.get('age'), monthly_budget: f.get('monthly_budget'),
          email_consent_checked: f.get('email_consent') === 'on',
          phone_consent_checked: f.get('phone_consent') === 'on',
          consent_version: CONSENT_VERSION, website: f.get('website'),
        }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) { setStatus('err'); setMsg(j.error ?? 'Ocurrió un error.'); return; }
      setStatus('ok');
    } catch { setStatus('err'); setMsg('Error de red. Inténtalo de nuevo.'); }
  }

  if (status === 'ok') {
    return <p className="rounded-lg border border-emerald-700 bg-emerald-950 p-4 text-sm text-emerald-300">Recibimos tu solicitud. Revisa tu correo: te escribiremos para coordinar una llamada o Zoom.</p>;
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <input name="full_name" required placeholder="Nombre completo" className={input} />
      <input name="email" type="email" required placeholder="Correo electrónico" className={input} />
      <input name="phone" placeholder="Teléfono (opcional)" className={input} />
      <div className="grid grid-cols-3 gap-2">
        <input name="state" maxLength={2} placeholder="Estado" className={input} />
        <input name="age" type="number" placeholder="Edad" className={input} />
        <input name="monthly_budget" type="number" placeholder="$/mes" className={input} />
      </div>
      <label className="flex gap-2 text-[11px] text-slate-400"><input type="checkbox" name="email_consent" required className="mt-0.5" /><span>{EMAIL_CONSENT_TEXT}</span></label>
      <label className="flex gap-2 text-[11px] text-slate-400"><input type="checkbox" name="phone_consent" className="mt-0.5" /><span>{PHONE_CONSENT_TEXT}</span></label>
      {status === 'err' && <p className="text-sm text-red-400">{msg}</p>}
      <button disabled={status === 'sending'} className="w-full rounded-lg bg-emerald-400 py-2 text-sm font-semibold text-black disabled:opacity-60">{status === 'sending' ? 'Enviando…' : cta}</button>
    </form>
  );
}
