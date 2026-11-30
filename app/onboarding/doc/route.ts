import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { BUCKET } from '@/lib/onboarding';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Abre un documento con un enlace firmado de 60 s. El acceso lo decide RLS: staff ve todo, el candidato solo lo suyo.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID.test(id)) return new NextResponse('No encontrado', { status: 404 });
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return NextResponse.redirect(new URL('/login', req.url));
  const { data: doc } = await sb.from('candidate_documents').select('candidate_id,storage_path,purged_at').eq('id', id).maybeSingle();
  if (!doc || doc.purged_at || !doc.storage_path) return new NextResponse('Documento no disponible', { status: 404 });
  const admin = supabaseAdmin();
  const { data: owner } = await admin.from('candidates').select('profile_id').eq('id', doc.candidate_id).maybeSingle();
  const path = String(doc.storage_path);
  if (!owner?.profile_id || !path.startsWith(`${owner.profile_id}/`) || path.includes('..')) return new NextResponse('Documento no disponible', { status: 404 });
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60);
  if (!data?.signedUrl) return new NextResponse('No se pudo abrir el documento', { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
