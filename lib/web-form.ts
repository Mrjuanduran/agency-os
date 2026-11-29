// Formulario externo (duran-capital.com). El SERVIDOR es la fuente de verdad de opciones y consentimientos.
// Si cambias un texto en la página, cámbialo aquí igual y sube WEB_CONSENT_VERSION en ambos lados.
export const WEB_CONSENT_VERSION = '2026-11-web-v1';

export type Lang = 'en' | 'es';
export type Kind = 'client' | 'team';
type Option = { value: string; en: string; es: string };

export const WEB_PRIORITIES: Option[] = [
  { value: 'Family & Income Protection', en: 'Family & Income Protection', es: 'Protección de la familia y los ingresos' },
  { value: 'Living Benefits', en: 'Living Benefits', es: 'Beneficios en vida' },
  { value: 'Tax-Advantaged / Legacy Planning', en: 'Tax-Advantaged / Legacy Planning', es: 'Planificación patrimonial y ventajas fiscales' },
];

export const WEB_STATUSES: Option[] = [
  { value: 'Licensed Life Agent', en: 'Licensed Life Agent', es: 'Agente de vida con licencia' },
  { value: 'Getting Licensed', en: 'Getting Licensed', es: 'Estoy sacando mi licencia' },
  { value: 'Experienced Closer / Sales', en: 'Experienced Closer / Sales', es: 'Closer o vendedor con experiencia' },
  { value: 'Hungry Beginner / No Experience', en: 'Hungry Beginner / No Experience', es: 'Sin experiencia, con muchas ganas' },
];

// Mismos valores que BUDGETS en lib/funnel.ts (aquí solo la etiqueta en inglés para el correo)
export const BUDGET_EN: Record<string, string> = {
  lt100: 'Under $100 a month', '100_250': '$100 – $250 a month', '250_500': '$250 – $500 a month',
  '500_1000': '$500 – $1,000 a month', gt1000: 'Over $1,000 a month', unsure: 'Not sure yet',
};

export const WEB_EMAIL_CONSENT: Record<Lang, string> = {
  en: 'I agree to receive emails from DURAN CAPITAL about this request, including messages drafted with AI assistance. I can unsubscribe at any time.',
  es: 'Acepto recibir correos de DURAN CAPITAL sobre esta solicitud, incluidos mensajes redactados con ayuda de inteligencia artificial. Puedo darme de baja en cualquier momento.',
};

export const WEB_SMS_CONSENT: Record<Kind, Record<Lang, string>> = {
  team: {
    en: 'I agree to receive calls and texts about this request at the number above. Optional. Message and data rates may apply. Reply STOP to opt out.',
    es: 'Acepto recibir llamadas y mensajes de texto sobre esta solicitud en el número indicado. Es opcional. Pueden aplicarse tarifas de mensajes y datos. Responde STOP para dejar de recibirlos.',
  },
  client: {
    en: 'I agree to receive calls and texts about this request at the number above. Optional and not a condition of purchase. Message and data rates may apply. Reply STOP to opt out.',
    es: 'Acepto recibir llamadas y mensajes de texto sobre esta solicitud en el número indicado. Es opcional y no es condición de compra. Pueden aplicarse tarifas de mensajes y datos. Responde STOP para dejar de recibirlos.',
  },
};
