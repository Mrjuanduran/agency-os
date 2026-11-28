'use client';
import { useState } from 'react';
import { CONSENT_VERSION, EMAIL_CONSENT_TEXT, PHONE_CONSENT_TEXT } from '@/lib/consent';
import { BUDGETS, PRIORITIES } from '@/lib/funnel';

const control =
  'h-12 w-full rounded-lg border border-[#475569] bg-[#0f172a] px-3 text-base text-[#f8fafc] placeholder:text-[#94a3b8] outline-none focus:border-[#34d399] focus:ring-2 focus:ring-[#34d399]/30';
const label = 'mb-1.5 block text-sm font-medium text-[#cbd5e1]';
const hint = 'mt-1.5 text-xs leading-snug text-[#94a3b8]';

type Done = {
  name: string; email: string; priorityLabel: string; phoneConsent: boolean;
  consentedAt: string; version: string; bookingUrl: string | null;
};

export default function CaptureForm({ funnelSlug, cta }: { funnelSlug: string; cta: string }) {
  const [status, setStatus] = useState<'idle' | 'sending' | 'err'>('idle');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState<Done | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setStatus('sending');
    setMsg('');
    try {
      const res = await fetch('/api/leads/capture', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          funnel_slug: funnelSlug,
          full_name: f.get('full_name'), email: f.get('email'), phone: f.get('phone'),
          state: f.get('state'), age: f.get('age'),
          budget_range: f.get('budget_range'), priority: f.get('priority'),
          email_consent_checked: f.get('email_consent') === 'on',
          phone_consent_checked: f.get('phone_consent') === 'on',
          consent_version: CONSENT_VERSION, website: f.get('website'),
        }),
      });
      const j = await res.json();
      if (!res.ok || !j.ok) { setStatus('err'); setMsg(j.error ?? 'Ocurrió un error. Inténtalo de nuevo.'); return; }
      setDone({
        name: String(f.get('full_name')), email: String(f.get('email')),
        priorityLabel: j.summary?.priority_label ?? '', phoneConsent: !!j.summary?.phone_consent,
        consentedAt: j.summary?.consented_at ?? new Date().toISOString(),
        version: j.summary?.consent_version ?? CONSENT_VERSION, bookingUrl: j.booking_url ?? null,
      });
    } catch {
      setStatus('err');
      setMsg('Error de conexión. Revisa tu internet e inténtalo de nuevo.');
    }
  }

  if (done) {
    const first = done.name.split(' ')[0];
    const when = new Date(done.consentedAt).toLocaleString('es-US', { dateStyle: 'medium', timeStyle: 'short' });
    return (
      <div className="rounded-2xl border border-[#475569] bg-[#0f172a] p-5" role="status">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#059669] text-xl text-white" aria-hidden>✓</div>
        <h2 className="text-xl font-bold text-[#f8fafc]">¡Listo, {first}! Recibimos tu solicitud</h2>
        <p className="mt-1 text-sm text-[#cbd5e1]">Siguiente paso: elige el momento que mejor te quede para tu llamada o Zoom.</p>

        {done.bookingUrl ? (
          <a href={done.bookingUrl} target="_blank" rel="noopener noreferrer"
            className="mt-4 flex h-14 w-full items-center justify-center rounded-xl border border-emerald-500 bg-[#059669] px-4 text-center text-[17px] font-bold text-white hover:bg-[#047857] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#6ee7b7]">
            Agendar mi llamada o Zoom ahora
          </a>
        ) : (
          <p className="mt-4 rounded-lg border border-[#475569] p-3 text-sm text-[#cbd5e1]">Te escribiremos al correo que indicaste para coordinar la llamada o Zoom.</p>
        )}

        <dl className="mt-5 space-y-2 border-t border-[#334155] pt-4 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-[#94a3b8]">Tu interés</dt><dd className="text-right text-[#f8fafc]">{done.priorityLabel || '—'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-[#94a3b8]">Correo</dt><dd className="text-right text-[#f8fafc]">{done.email} · autorizado ✓</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-[#94a3b8]">Llamada o Zoom</dt><dd className="text-right text-[#f8fafc]">{done.phoneConsent ? 'autorizado ✓' : 'no autorizado (solo por correo)'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-[#94a3b8]">Consentimiento registrado</dt><dd className="text-right text-[#f8fafc]">{when}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-[#94a3b8]">
          Te enviamos un correo de bienvenida; si no lo ves, revisa spam. Puedes darte de baja en cualquier momento con el enlace Unsubscribe de cada mensaje. Versión del texto aceptado: {done.version}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      <div><label htmlFor="full_name" className={label}>Nombre completo</label>
        <input id="full_name" name="full_name" required autoComplete="name" placeholder="Ej. María Pérez" className={control} /></div>

      <div><label htmlFor="email" className={label}>Correo electrónico</label>
        <input id="email" name="email" type="email" required autoComplete="email" placeholder="tucorreo@ejemplo.com" className={control} /></div>

      <div><label htmlFor="phone" className={label}>Teléfono <span className="font-normal text-[#94a3b8]">(opcional, para tu llamada)</span></label>
        <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(305) 555-0142" className={control} /></div>

      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="state" className={label}>Estado donde vives</label>
          <input id="state" name="state" required maxLength={2} autoComplete="address-level1" placeholder="FL" className={`${control} uppercase`} /></div>
        <div><label htmlFor="age" className={label}>Tu edad</label>
          <input id="age" name="age" type="number" required min={18} max={85} inputMode="numeric" placeholder="35" className={control} /></div>
      </div>

      <div>
        <label htmlFor="budget_range" className={label}>¿Cuánto podrías destinar al mes a tu protección?</label>
        <select id="budget_range" name="budget_range" required defaultValue="" className={control}>
          <option value="" disabled>Selecciona un rango</option>
          {BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>
        <p className={hint}>Un estimado cómodo para ti: no es tu sueldo ni tus gastos totales, y no es un compromiso.</p>
      </div>

      <div>
        <label htmlFor="priority" className={label}>¿Qué te interesa priorizar hoy?</label>
        <select id="priority" name="priority" required defaultValue="" className={control}>
          <option value="" disabled>Selecciona una opción</option>
          {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </div>

      <fieldset className="space-y-3 rounded-xl border border-[#334155] p-3.5">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[#cbd5e1]">Tu autorización</legend>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-[#cbd5e1]">
          <input type="checkbox" name="email_consent" required className="cb" />
          <span><b className="text-[#f8fafc]">Correo (obligatorio).</b> {EMAIL_CONSENT_TEXT}</span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-[#cbd5e1]">
          <input type="checkbox" name="phone_consent" className="cb" />
          <span><b className="text-[#f8fafc]">Llamada o Zoom (opcional).</b> {PHONE_CONSENT_TEXT}</span>
        </label>
      </fieldset>

      {status === 'err' && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{msg}</p>}

      <button disabled={status === 'sending'}
        className="h-14 w-full rounded-xl border border-emerald-500 bg-[#059669] px-4 text-[19px] font-bold text-white hover:bg-[#047857] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#6ee7b7] disabled:opacity-60">
        {status === 'sending' ? 'Enviando…' : cta}
      </button>
      <p className="text-center text-sm text-[#cbd5e1]">Sin compromiso · Revisión clara de tus opciones</p>
    </form>
  );
}
