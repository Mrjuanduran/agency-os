// Opciones del formulario (compartidas entre navegador y servidor: el servidor SIEMPRE valida contra esta lista).
export const PRIORITIES = [
  { value: 'family_living_benefits', label: 'Protección familiar y beneficios en vida' },
  { value: 'long_term_indexed', label: 'Protección a largo plazo con acumulación indexada' },
  { value: 'both', label: 'Quiero revisar ambas opciones' },
] as const;

export const BUDGETS = [
  { value: 'lt100', label: 'Menos de $100 al mes', amount: 75 },
  { value: '100_250', label: '$100 – $250 al mes', amount: 175 },
  { value: '250_500', label: '$250 – $500 al mes', amount: 375 },
  { value: '500_1000', label: '$500 – $1,000 al mes', amount: 750 },
  { value: 'gt1000', label: 'Más de $1,000 al mes', amount: 1250 },
  { value: 'unsure', label: 'Aún no lo sé', amount: null },
] as const;
