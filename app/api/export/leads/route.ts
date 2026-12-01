import { NextResponse } from 'next/server';
import { getSessionProfile } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { SCORE_LABEL, TYPE_LABEL, parseFilters } from '@/lib/crm';
import { applyFilters, contactMatches } from '@/lib/pipeline';
import { toCsv } from '@/lib/csv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX = 20000;

// Solo el CEO: el archivo incluye correo y teléfono.
export async function GET(req: Request) {
  const s = await getSessionProfile();
  if (s?.profile?.role !== 'ceo') return new NextResponse('No autorizado', { status: 403 });
  const f = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const admin = supabaseAdmin();
  const ids = f.q ? await contactMatches(f.q) : null;
  const rows: any[] = [];
  for (let from = 0; from < MAX; from += 1000) {
    let q = applyFilters(admin.from('leads').select('full_name,email,phone,lead_type,stage,score,score_label,state,age,qualification_data,email_consent,tcpa_consent,unsubscribed,annualized_premium,scheduled_at,created_at,agents(profiles(full_name))'), f, ids);
    if (f.stage) q = q.eq('stage', f.stage);
    const { data, error } = await q.order('created_at', { ascending: false }).order('id').range(from, from + 999);
    if (error) return new NextResponse('No se pudo exportar. Inténtalo de nuevo.', { status: 500 });
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  const yes = (v: unknown) => (v ? 'Sí' : 'No');
  const csv = toCsv(
    ['Nombre', 'Correo', 'Teléfono', 'Tipo', 'Etapa', 'Puntaje', 'Calificación', 'Agente', 'Estado', 'Edad', 'Interés', 'Presupuesto', 'Idioma', 'Origen', 'Autoriza correo', 'Autoriza llamada', 'Dado de baja', 'Prima anualizada', 'Cita', 'Creado'],
    rows.map((l) => {
      const q = l.qualification_data ?? {};
      return [l.full_name, l.email, l.phone, TYPE_LABEL[l.lead_type], l.stage, l.score, SCORE_LABEL[l.score_label] ?? '', l.agents?.profiles?.full_name ?? '', l.state, l.age, q.priority_label, q.budget_label,
        q.language === 'en' ? 'Inglés' : 'Español', q.source ?? 'Formulario del sistema', yes(l.email_consent), yes(l.tcpa_consent), yes(l.unsubscribed), Number(l.annualized_premium) || 0, l.scheduled_at, l.created_at];
    }),
  );
  console.log(`export de ${rows.length} leads por ${s.profile.id}`);
  return new NextResponse(csv, { headers: {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
    'cache-control': 'no-store',
  } });
}
