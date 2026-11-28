import 'server-only';
import { createClient } from '@supabase/supabase-js';

// Cliente sin esquema tipado (any): evita errores de tipos como "parameter of type 'never'".
// Cuando generes tipos con `supabase gen types`, puedes tiparlo.
let client: any = null;

/** Cliente con service role: SOLO servidor (rutas API / server components). */
export function supabaseAdmin(): any {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}