import 'server-only';
import { resolveMx } from 'node:dns/promises';

/** Comprueba gratis que el dominio del correo tenga servidor de correo. null = no se pudo determinar. */
export async function hasMx(domain: string): Promise<boolean | null> {
  try {
    const r = await Promise.race([resolveMx(domain), new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), 2500))]);
    return Array.isArray(r) && r.length > 0;
  } catch (e: any) {
    return e?.code === 'ENOTFOUND' || e?.code === 'ENODATA' ? false : null;
  }
}
