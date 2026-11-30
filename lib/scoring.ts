// Calificación de leads (0–100) sin APIs de pago. Las reglas se editan en Configuración.
export const DEFAULT_RULES = {
  base: 20,
  budget: { lt100: 0, '100_250': 10, '250_500': 20, '500_1000': 30, gt1000: 35, unsure: 5 } as Record<string, number>,
  phone_valid: 10, call_consent: 15, email_good: 10,
  email_disposable: -40, email_no_mx: -30, email_typo: -10, email_role: -10,
  phone_invalid: -20, name_suspicious: -20,
  age_bonus: { min: 25, max: 60, points: 10 },
  thresholds: { premium: 70, standard: 40 },
};
export type Rules = typeof DEFAULT_RULES;

export function mergeRules(saved: any): Rules {
  const d = DEFAULT_RULES, s = saved && typeof saved === 'object' ? saved : {};
  return { ...d, ...s, budget: { ...d.budget, ...(s.budget ?? {}) }, age_bonus: { ...d.age_bonus, ...(s.age_bonus ?? {}) }, thresholds: { ...d.thresholds, ...(s.thresholds ?? {}) } };
}

const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'sharklasers.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'tempail.com', 'mailnesia.com', 'spamgourmet.com', 'moakt.com']);
const TYPO = new Set(['gmial.com', 'gmai.com', 'gamil.com', 'gmail.co', 'gmal.com', 'hotmial.com', 'hotmal.com', 'yaho.com', 'yahooo.com', 'outlok.com', 'icloud.co']);
const ROLE = new Set(['info', 'admin', 'test', 'noreply', 'no-reply', 'sales', 'contact', 'support', 'webmaster', 'postmaster', 'abuse', 'office', 'mail', 'email']);

export function normEmail(e: string) {
  const [local, domain = ''] = e.trim().toLowerCase().split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') return `${local.split('+')[0].replace(/\./g, '')}@gmail.com`;
  return `${local.split('+')[0]}@${domain}`;
}
export function normPhone(p?: string | null) {
  const d = String(p ?? '').replace(/\D/g, '');
  const n = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return n.length >= 10 ? n : null;
}
export const phoneValid = (n: string | null) =>
  !!n && /^[2-9]\d{2}[2-9]\d{6}$/.test(n) && !/^(\d)\1{9}$/.test(n) && n !== '2345678901' && !(n.slice(3, 6) === '555' && n.slice(6, 8) === '01');

export function scoreLead(i: { budget_range?: string; phone?: string | null; call_consent: boolean; email: string; full_name: string; age?: number | null; mx: boolean | null }, rules: Rules) {
  const b: { label: string; points: number }[] = [];
  const add = (label: string, points: number) => { if (points) b.push({ label, points }); };
  add('Base', rules.base);
  add(`Presupuesto: ${i.budget_range ?? '—'}`, rules.budget[i.budget_range ?? ''] ?? 0);
  const domain = i.email.split('@')[1]?.toLowerCase() ?? '', local = i.email.split('@')[0]?.toLowerCase() ?? '';
  let emailBad = false;
  if (DISPOSABLE.has(domain)) { add('Correo desechable', rules.email_disposable); emailBad = true; }
  if (i.mx === false) { add('El dominio del correo no recibe mensajes', rules.email_no_mx); emailBad = true; }
  if (TYPO.has(domain)) { add('Posible error de escritura en el correo', rules.email_typo); emailBad = true; }
  if (ROLE.has(local)) { add('Correo genérico (info@, admin@…)', rules.email_role); emailBad = true; }
  if (!emailBad) add('Correo de calidad', rules.email_good);
  const ph = normPhone(i.phone);
  if (ph) {
    if (phoneValid(ph)) { add('Teléfono válido', rules.phone_valid); if (i.call_consent) add('Autorizó llamada o Zoom', rules.call_consent); }
    else add('Teléfono con formato inválido', rules.phone_invalid);
  }
  const words = i.full_name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || /\d/.test(i.full_name) || /^(test|asdf|qwer|xxx|aaa|prueba)/i.test(i.full_name.trim())) add('Nombre sospechoso', rules.name_suspicious);
  if (i.age && i.age >= rules.age_bonus.min && i.age <= rules.age_bonus.max) add('Edad en el rango ideal', rules.age_bonus.points);
  const score = Math.max(0, Math.min(100, b.reduce((t, x) => t + x.points, 0)));
  const label = score >= rules.thresholds.premium ? 'premium' : score >= rules.thresholds.standard ? 'standard' : 'basic';
  return { score, label, breakdown: b };
}
