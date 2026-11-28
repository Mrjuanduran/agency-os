// Detecta SSN y números de tarjeta (validados con Luhn para evitar falsos positivos con teléfonos).
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const CARD = /\b(?:\d[ -]?){13,19}\b/g;

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function containsSensitive(value: unknown): boolean {
  if (typeof value === 'string') {
    if (SSN.test(value)) return true;
    for (const m of value.match(CARD) ?? []) {
      const d = m.replace(/\D/g, '');
      if (d.length >= 13 && d.length <= 19 && luhn(d)) return true;
    }
    return false;
  }
  if (Array.isArray(value)) return value.some(containsSensitive);
  if (value && typeof value === 'object') return Object.values(value).some(containsSensitive);
  return false;
}
