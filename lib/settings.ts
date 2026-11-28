import 'server-only';
import { supabaseAdmin } from './supabase/admin';

export type AgencySettings = {
  llc_name: string;
  business_address: string;
  fmo_name: string | null;
  fmo_contracting_email: string | null;
  ceo_email: string | null;
  cal_client_event_slug: string | null;
};

/** Lee agency_settings; si falla o está vacío, usa variables de entorno. */
export async function getAgencySettings(): Promise<AgencySettings> {
  const fallback: AgencySettings = {
    llc_name: process.env.NEXT_PUBLIC_LLC_NAME || 'Tu Agencia LLC',
    business_address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS || 'Dirección comercial pendiente',
    fmo_name: null,
    fmo_contracting_email: null,
    ceo_email: null,
    cal_client_event_slug: null,
  };
  try {
    const { data } = await supabaseAdmin()
      .from('agency_settings')
      .select('llc_name,business_address,fmo_name,fmo_contracting_email,ceo_email,cal_client_event_slug')
      .eq('id', 1)
      .maybeSingle();
    if (!data) return fallback;
    const clean = Object.fromEntries(
      Object.entries(data as Record<string, unknown>).filter(([, v]) => v !== null && v !== ''),
    );
    return { ...fallback, ...clean } as AgencySettings;
  } catch {
    return fallback;
  }
}
