/** Enlace de agenda (Cal.com) con nombre y correo precargados. Devuelve null si no hay agenda configurada. */
export function buildBookingUrl(slug: string | null | undefined, p: { name: string; email: string }): string | null {
  const base = process.env.NEXT_PUBLIC_CAL_BOOKING_URL || (slug ? `https://cal.com/${slug.replace(/^\/+/, '')}` : '');
  if (!base) return null;
  try {
    const u = new URL(base);
    u.searchParams.set('name', p.name);
    u.searchParams.set('email', p.email);
    return u.toString();
  } catch {
    return null;
  }
}
