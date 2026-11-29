'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_OK = /^https:\/\/[^\s]+$/i;
const SLUG_OK = /^[A-Za-z0-9._\-\/]{0,120}$/;
const STATUSES = ['active', 'paused', 'inactive'];

const back = (f: FormData) => {
  const r = String(f.get('returnTo') ?? '');
  return /^\/ceo(\/|\?|$)/.test(r) ? r : '/ceo';
};
const go = (path: string, k: 'ok' | 'err', m: string) => {
  const [p, q] = path.split('?');
  const sp = new URLSearchParams(q ?? '');
  sp.delete('ok'); sp.delete('err'); sp.set(k, m);
  return `${p}?${sp.toString()}`;
};
const num = (v: FormDataEntryValue | null, min: number, max: number) => {
  const n = Number(String(v ?? '').trim());
  return String(v ?? '').trim() !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const txt = (f: FormData, k: string, max = 200) => String(f.get(k) ?? '').trim().slice(0, max);

export async function toggleRotation(f: FormData) {
  await requireRole(['ceo']);
  const to = back(f);
  const id = txt(f, 'agentId');
  if (!UUID.test(id)) redirect(go(to, 'err', 'Agente inválido.'));
  const on = f.get('on') === '1';
  const { error } = await supabaseAdmin().from('agents').update({ round_robin_active: on }).eq('id', id);
  if (error) redirect(go(to, 'err', 'No se pudo actualizar la rotación.'));
  redirect(go(to, 'ok', on ? 'Agente activado en la rotación.' : 'Agente pausado en la rotación.'));
}

async function saveAgent(id: string, patch: Record<string, unknown>) {
  const admin = supabaseAdmin();
  const { error } = await admin.from('agents').update(patch).eq('id', id);
  if (error) return false;
  // Si cambia el nivel, las pólizas aún en underwriting se recalculan; las emitidas conservan su nivel
  if (typeof patch.comp_level === 'number') {
    await admin.from('policies').update({ agent_comp_level: patch.comp_level }).eq('agent_id', id).eq('status', 'underwriting');
  }
  return true;
}

export async function updateAgent(f: FormData) {
  await requireRole(['ceo']);
  const to = back(f);
  const id = txt(f, 'agentId');
  const level = num(f.get('comp_level'), 0, 150);
  const status = txt(f, 'status');
  const exp = txt(f, 'license_expiration', 10);
  const state = txt(f, 'license_state', 2).toUpperCase();
  if (!UUID.test(id) || level === null || !STATUSES.includes(status) || (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) || (state && !/^[A-Z]{2}$/.test(state))) {
    redirect(go(to, 'err', 'Revisa los datos: nivel entre 0 y 150, estado válido, estado de licencia de 2 letras y fecha correcta.'));
  }
  const ok = await saveAgent(id, { npn: txt(f, 'npn', 20) || null, license_state: state || null, license_expiration: exp || null, comp_level: level, status });
  redirect(go(to, ok ? 'ok' : 'err', ok ? 'Agente actualizado.' : 'No se pudo guardar el agente.'));
}

export async function updateAgentLevel(f: FormData) {
  await requireRole(['ceo']);
  const to = back(f);
  const id = txt(f, 'agentId');
  const level = num(f.get('comp_level'), 0, 150);
  if (!UUID.test(id) || level === null) redirect(go(to, 'err', 'El nivel debe estar entre 0 y 150.'));
  const ok = await saveAgent(id, { comp_level: level });
  redirect(go(to, ok ? 'ok' : 'err', ok ? 'Nivel actualizado: overrides recalculados.' : 'No se pudo guardar el nivel.'));
}

export async function saveSettings(f: FormData) {
  await requireRole(['ceo']);
  const to = '/ceo/settings';
  const fail = (m: string) => redirect(go(to, 'err', m));

  const llc = txt(f, 'llc_name', 120), addr = txt(f, 'business_address', 250);
  if (!llc || !addr) fail('El nombre legal de la LLC y la dirección comercial son obligatorios.');
  for (const k of ['ceo_email', 'fmo_contracting_email']) {
    const v = txt(f, k);
    if (v && !EMAIL_RE.test(v)) fail('Revisa los correos electrónicos.');
  }
  for (const k of ['pre_licensing_url', 'qa_zoom_url', 'eo_partner_url', 'ce_partner_url']) {
    const v = txt(f, k, 500);
    if (v && !URL_OK.test(v)) fail('Los enlaces deben empezar con https://');
  }
  for (const k of ['cal_client_event_slug', 'cal_recruit_event_slug']) {
    if (!SLUG_OK.test(txt(f, k))) fail('El enlace de Cal.com solo admite letras, números, guiones y "/" (ejemplo: usuario/consulta).');
  }
  const ceoLevel = num(f.get('ceo_comp_level'), 0, 150);
  const defLevel = num(f.get('default_agent_comp_level'), 0, 150);
  const adC = num(f.get('ad_spend_clients'), 0, 10_000_000);
  const adR = num(f.get('ad_spend_recruit'), 0, 10_000_000);
  if (ceoLevel === null || defLevel === null || adC === null || adR === null) fail('Revisa los niveles (0–150) y la inversión publicitaria (0 o más).');

  let tiers: unknown;
  try {
    tiers = JSON.parse(txt(f, 'commission_tiers', 4000) || '[]');
    if (!Array.isArray(tiers) || tiers.some((t: any) => typeof t?.level !== 'number' || typeof t?.requirement !== 'string')) throw new Error();
  } catch { fail('La tabla de ascensos debe ser una lista JSON como [{"level":80,"requirement":"..."}].'); }

  const admin = supabaseAdmin();
  const { data: cur } = await admin.from('agency_settings').select('ceo_comp_level').eq('id', 1).maybeSingle();
  const { error } = await admin.from('agency_settings').update({
    llc_name: llc, business_address: addr, fmo_name: txt(f, 'fmo_name') || null,
    fmo_contracting_email: txt(f, 'fmo_contracting_email') || null, ceo_email: txt(f, 'ceo_email') || null,
    contract_version: txt(f, 'contract_version', 40) || 'ICA-2026.11',
    ceo_comp_level: ceoLevel, default_agent_comp_level: defLevel, commission_tiers: tiers,
    pre_licensing_url: txt(f, 'pre_licensing_url', 500) || null, qa_zoom_url: txt(f, 'qa_zoom_url', 500) || null,
    eo_partner_url: txt(f, 'eo_partner_url', 500) || null, ce_partner_url: txt(f, 'ce_partner_url', 500) || null,
    cal_client_event_slug: txt(f, 'cal_client_event_slug') || null, cal_recruit_event_slug: txt(f, 'cal_recruit_event_slug') || null,
    class_schedule: txt(f, 'class_schedule', 1000) || null,
    ad_spend_clients: adC, ad_spend_recruit: adR, updated_at: new Date().toISOString(),
  }).eq('id', 1);
  if (error) fail('No se pudo guardar la configuración.');
  // Si cambia tu nivel, las pólizas en underwriting se recalculan
  if (cur && Number(cur.ceo_comp_level) !== ceoLevel) {
    await admin.from('policies').update({ ceo_comp_level: ceoLevel }).eq('status', 'underwriting');
  }
  for (const p of ['/', '/privacy', '/terms', '/disclosures', '/login', '/ceo', '/ceo/settings']) revalidatePath(p);
  redirect(go(to, 'ok', 'Configuración guardada.'));
}
