'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type N = { id: string; title: string; body: string; href: string; at: string; hot?: boolean; read?: boolean };
const KEY = 'notify-since';

export default function NotifyCenter() {
  const router = useRouter();
  const [items, setItems] = useState<N[]>([]);
  const [toasts, setToasts] = useState<N[]>([]);
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const [perm, setPerm] = useState('default');
  const seen = useRef(new Set<string>());
  const since = useRef('');
  const first = useRef(true);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(true);
  const base = useRef('');

  useEffect(() => {
    base.current = document.title;
    const on = localStorage.getItem('notify-sound') !== 'off';
    setSound(on); soundRef.current = on;
    if ('Notification' in window) setPerm(Notification.permission);
    const unlock = () => { try { const C = window.AudioContext || (window as any).webkitAudioContext; audio.current = audio.current ?? new C(); audio.current!.resume(); } catch { /* sin audio */ } };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const beep = useCallback(() => {
    const c = audio.current;
    if (!soundRef.current || !c) return;
    try {
      [[880, 0], [1175, 0.16]].forEach(([f, t]) => {
        const o = c.createOscillator(), g = c.createGain(), s = c.currentTime + t;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.25, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.3);
        o.connect(g); g.connect(c.destination); o.start(s); o.stop(s + 0.32);
      });
    } catch { /* sin audio */ }
  }, []);

  const poll = useCallback(async () => {
    try {
      if (!since.current) {
        const saved = localStorage.getItem(KEY);
        since.current = saved && saved > new Date(Date.now() - 24 * 3600e3).toISOString() ? saved : new Date(Date.now() - 5 * 60e3).toISOString();
      }
      const r = await fetch(`/api/notifications?since=${encodeURIComponent(since.current)}`, { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      since.current = j.now; localStorage.setItem(KEY, j.now);
      const fresh: N[] = (j.items as N[]).filter((i) => !seen.current.has(i.id));
      const wasFirst = first.current; first.current = false;
      if (!fresh.length) return;
      fresh.forEach((i) => seen.current.add(i.id));
      setItems((p) => [...fresh.map((i) => ({ ...i, read: false })), ...p].slice(0, 30));
      const recent = fresh.filter((i) => !wasFirst || Date.now() - new Date(i.at).getTime() < 120e3); // lo viejo va solo a la campana
      if (recent.length) {
        setToasts((p) => [...recent, ...p].slice(0, 4));
        beep();
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') recent.forEach((i) => new Notification(i.title, { body: i.body }));
        recent.filter((i) => !i.hot).forEach((i) => setTimeout(() => setToasts((p) => p.filter((x) => x.id !== i.id)), 12000));
        router.refresh();
      }
    } catch { /* sin red: se reintenta */ }
  }, [beep, router]);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 20000);
    const vis = () => { if (!document.hidden) poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [poll]);

  const unread = items.filter((i) => !i.read).length;
  useEffect(() => { if (base.current) document.title = unread ? `(${unread}) ${base.current}` : base.current; }, [unread]);

  const go = (n: N) => { setToasts((p) => p.filter((x) => x.id !== n.id)); setItems((p) => p.map((x) => (x.id === n.id ? { ...x, read: true } : x))); setOpen(false); router.push(n.href); };
  const toggleSound = () => { const v = !sound; setSound(v); soundRef.current = v; localStorage.setItem('notify-sound', v ? 'on' : 'off'); if (v) beep(); };

  return (
    <>
      <div className="relative">
        <button type="button" aria-label={`Notificaciones: ${unread} sin leer`} onClick={() => { setOpen((o) => !o); setItems((p) => p.map((x) => ({ ...x, read: true }))); }}
          className="relative h-9 rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:bg-slate-800">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 9a6 6 0 0 0-12 0c0 7-2 8-2 8h16s-2-1-2-8M10 21h4" /></svg>{unread > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center bg-gold px-1 font-mono text-[11px] font-bold text-ink">{unread}</span>}
        </button>
        {open && (
          <div className="absolute right-0 top-11 z-50 w-[min(92vw,22rem)] rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <b className="text-slate-100">Notificaciones</b>
              <div className="flex gap-2">
                <button type="button" onClick={toggleSound} className="rounded-md border border-slate-600 px-2 py-1 text-slate-200">{sound ? 'Sonido activado' : 'Sonido apagado'}</button>
                {perm === 'default' && <button type="button" onClick={async () => setPerm(await Notification.requestPermission())} className="rounded-md border border-slate-600 px-2 py-1 text-slate-200">Avisos del navegador</button>}
              </div>
            </div>
            <ul className="max-h-80 space-y-1.5 overflow-auto">
              {items.map((n) => (
                <li key={n.id}><button type="button" onClick={() => go(n)} className="w-full rounded-lg border border-slate-800 p-2.5 text-left hover:bg-slate-800">
                  <div className="text-sm font-semibold text-slate-100">{n.title}</div><div className="text-xs text-slate-300">{n.body}</div>
                </button></li>
              ))}
              {!items.length && <li className="p-3 text-center text-xs text-slate-400">Sin novedades por ahora.</li>}
            </ul>
          </div>
        )}
      </div>
      <div className="pointer-events-none fixed right-3 top-16 z-50 w-[min(92vw,22rem)] space-y-2" aria-live="polite">
        {toasts.map((n) => (
          <div key={n.id} role="status" className={`toast pointer-events-auto rounded-xl border p-3 shadow-xl ${n.hot ? 'border-amber-400 bg-amber-950' : 'border-gold bg-slate-900'}`}>
            <button type="button" onClick={() => go(n)} className="block w-full text-left">
              <div className="text-sm font-bold text-slate-100">{n.title}</div><div className="mt-0.5 text-xs text-slate-200">{n.body}</div>
            </button>
            <button type="button" onClick={() => setToasts((p) => p.filter((x) => x.id !== n.id))} className="mt-2 text-xs text-slate-300 underline">Cerrar</button>
          </div>
        ))}
      </div>
    </>
  );
}
