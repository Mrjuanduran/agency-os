import 'server-only';
import { normEmail } from './scoring';

// Límite de envíos en memoria: suficiente para una sola instancia (Render). Se reinicia con cada despliegue.
const MIN = 60_000;
const LIMITS = {
  ip: { max: 5, windowMs: 10 * MIN },      // por conexión
  email: { max: 3, windowMs: 60 * MIN },   // por correo: evita que usen el formulario para bombardear a alguien
  total: { max: 60, windowMs: 10 * MIN },  // tope general, por si el atacante cambia de IP y de correo
};
const hits = new Map<string, number[]>();

/** Devuelve false si el envío supera algún límite. Solo cuenta los envíos aceptados. */
export function allowSubmission(ip: string | null, email: string, now = Date.now()): boolean {
  const checks: [string, { max: number; windowMs: number }][] = [
    [`ip:${ip ?? 'desconocida'}`, LIMITS.ip], [`email:${normEmail(email)}`, LIMITS.email], ['total', LIMITS.total],
  ];
  const recent = checks.map(([key, l]) => (hits.get(key) ?? []).filter((t) => now - t < l.windowMs));
  if (checks.some(([, l], i) => recent[i].length >= l.max)) return false;
  checks.forEach(([key], i) => hits.set(key, [...recent[i], now]));
  if (hits.size > 5000) hits.forEach((v, k) => { if (now - (v[v.length - 1] ?? 0) > LIMITS.email.windowMs) hits.delete(k); });
  return true;
}
