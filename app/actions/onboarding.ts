'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { isIP } from 'node:net';
import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getAgencySettings } from '@/lib/settings';
import { draftContractingIntro } from '@/lib/ai';
import { sendRaw, esc } from '@/lib/email';
import { etToday, licenseChip } from '@/lib/kpi';
import { BUCKET, DOC_LABEL, allDone, editable, u2, type Progress } from '@/lib/onboarding';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

const backTo = (f: FormData, fallback: string) => {
  const r = String(f.get('returnTo') ?? '');
  return /^\/(candidate|onboarding|ceo\/onboarding)(\?|$)/.test(r) ? r : fallback;
};
const go = (path: string, k: 'ok' | 'err', m: string) => {
  const [p, q] = path.split('?');
  const sp = new URLSearchParams(q ?? '');
  sp.delete('ok'); sp.delete('err'); sp.set(k, m);
  return `${p}?${sp.toString()}`;
};
const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? '').trim().slice(0, max);

async function event(admin: any, candidateId: string, actorId: string | null, name: string, detail: string) {
  await admin.from('onboarding_events').insert({ candidate_id: candidateId, actor_id: actorId, event: name, detail });
}

/** Recalcula el estado: con licencia, E&O, W-9 y acuerdo completos pasa a "Listo para revisión". */
async function refreshStatus(admin: any, id: string) {
  const { data: c } = await admin.from('candidates').select('status,step_progress').eq('id', id).maybeSingle();
  if (!c || !editable(c.status)) return;
  const next = allDone(c.step_progress) ? 'ready_for_review' : 'in_progress';
  if (next !== c.status) await admin.from('candidates').update({ status: next }).eq('id', id);
  if (next === 'ready_for_review' && c.status !== 'ready_for_review') await event(admin, id, null, 'ready_for_review', 'Expediente completo: listo para revisión');
}

async function myCandidate() {
  const { sb, user, profile } = await requireRole(['candidate']);
  const { data: c } = await sb.from('candidates').select('*').eq('profile_id', user.id).maybeSingle();
  return { user, profile, c };
}
const guard = (c: any, to: string) => {
  if (!c) redirect(go(to, 'err', 'Tu expediente aún no está creado. Pide ayuda al equipo.'));
  if (!editable(c.status)) redirect(go(to, 'err', 'Tu expediente ya fue enviado a la FMO y no se puede modificar.'));
};

/* ---------------------------- CANDIDATO ---------------------------- */

export async function startCourse() {
  const to = '/candidate';
  const { profile, c } = await myCandidate();
  guard(c, to);
  const admin = supabaseAdmin();
  await admin.from('candidates').update({ step_progress: { ...(c.step_progress ?? {}), course_started: true } }).eq('id', c.id);
  await event(admin, c.id, profile.id, 'course_started', 'El candidato inició el curso Pre-Licensing');
  redirect(go(to, 'ok', 'Paso 1 completado.'));
}

export async function saveProgress(f: FormData) {
  const to = '/candidate';
  const { profile, c } = await myCandidate();
  guard(c, to);
  const p: Progress = c.step_progress ?? {};
  const score = Number(t(f, 'simulator_score', 5));
  if (!Number.isFinite(score) || score < 0 || score > 100) redirect(go(to, 'err', 'El puntaje del simulador debe estar entre 0 y 100.'));
  const exam = f.get('state_exam_passed') === 'on' && score >= 80; // el examen solo cuenta con simulador ≥ 80%
  const fp = f.get('fingerprints_done') === 'on' && exam;           // huellas solo después del examen
  const admin = supabaseAdmin();
  await admin.from('candidates').update({ step_progress: { ...p, simulator_score: score, state_exam_passed: exam, fingerprints_done: fp } }).eq('id', c.id);
  await event(admin, c.id, profile.id, 'progress_saved', `Simulador ${score}% · examen ${exam ? 'aprobado' : 'pendiente'} · huellas ${fp ? 'listas' : 'pendientes'}`);
  redirect(go(to, 'ok', 'Progreso guardado.'));
}

export async function uploadDocument(f: FormData) {
  const to = '/candidate';
  const { user, profile, c } = await myCandidate();
  guard(c, to);
  const docType = t(f, 'docType', 10);
  if (!['license', 'coi', 'w9'].includes(docType)) redirect(go(to, 'err', 'Tipo de documento inválido.'));
  const p: Progress = c.step_progress ?? {};
  if (docType === 'license' && c.track === 'unlicensed' && !u2(p)) redirect(go(to, 'err', 'Completa primero el paso anterior.'));
  if (docType === 'coi' && !p.license_uploaded) redirect(go(to, 'err', 'Sube primero tu licencia.'));
  if (docType === 'w9' && !p.eo_uploaded) redirect(go(to, 'err', 'Sube primero tu COI de E&O.'));

  const file = f.get('file');
  if (!(file instanceof File) || file.size === 0) redirect(go(to, 'err', 'Selecciona un archivo.'));
  if (file.size > MAX_BYTES) redirect(go(to, 'err', 'El archivo supera los 8 MB.'));
  if (!TYPES.includes(file.type)) redirect(go(to, 'err', 'Solo se aceptan PDF, JPG o PNG.'));

  const patch: Record<string, unknown> = {};
  if (docType === 'license') {
    const npn = t(f, 'npn', 12), state = t(f, 'license_state', 2).toUpperCase(), exp = t(f, 'license_expiration', 10);
    if (!/^\d{5,10}$/.test(npn) || !/^[A-Z]{2}$/.test(state) || !/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
      redirect(go(to, 'err', 'Indica tu NPN (5 a 10 dígitos), el estado de la licencia (2 letras) y la fecha de vencimiento.'));
    }
    if (exp < etToday()) redirect(go(to, 'err', 'La fecha de vencimiento no puede estar en el pasado.'));
    Object.assign(patch, { npn, license_state: state, license_expiration: exp });
  }

  const admin = supabaseAdmin();
  const { data: old } = await admin.from('candidate_documents').select('id,storage_path').eq('candidate_id', c.id).eq('doc_type', docType).is('purged_at', null);
  const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-80);
  const path = `${user.id}/${docType}-${Date.now()}-${safe}`;
  const { error: upErr } = await admin.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (upErr) redirect(go(to, 'err', 'No se pudo subir el archivo. Inténtalo de nuevo.'));
  if (old?.length) { // reemplazo: se elimina el documento anterior
    const paths = old.map((o: any) => o.storage_path).filter(Boolean);
    if (paths.length) await admin.storage.from(BUCKET).remove(paths);
    await admin.from('candidate_documents').delete().in('id', old.map((o: any) => o.id));
  }
  await admin.from('candidate_documents').insert({ candidate_id: c.id, doc_type: docType, storage_path: path, file_name: file.name.slice(0, 120) });
  const flag = ({ license: 'license_uploaded', coi: 'eo_uploaded', w9: 'w9_uploaded' } as Record<string, string>)[docType];
  await admin.from('candidates').update({
    ...patch, step_progress: { ...p, [flag]: true }, docs_verified: { ...(c.docs_verified ?? {}), [docType]: false },
  }).eq('id', c.id);
  await refreshStatus(admin, c.id);
  await event(admin, c.id, profile.id, 'document_uploaded', `${DOC_LABEL[docType]}: ${file.name.slice(0, 80)}`);
  redirect(go(to, 'ok', `${DOC_LABEL[docType]} subido.`));
}

export async function signAgreement(f: FormData) {
  const to = '/candidate';
  const { profile, c } = await myCandidate();
  guard(c, to);
  const p: Progress = c.step_progress ?? {};
  if (!p.w9_uploaded) redirect(go(to, 'err', 'Sube primero tu W-9.'));
  const name = t(f, 'signature', 120);
  if (f.get('agree') !== 'on' || name.split(/\s+/).length < 2 || name.length < 5) {
    redirect(go(to, 'err', 'Marca la casilla de aceptación y escribe tu nombre completo para firmar.'));
  }
  const xff = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  const ip = isIP(xff) ? xff : null;
  const settings = await getAgencySettings();
  const admin = supabaseAdmin();
  const { data: st } = await admin.from('agency_settings').select('contract_version').eq('id', 1).maybeSingle();
  const version = st?.contract_version ?? 'ICA';
  await admin.from('candidates').update({
    agreement_version: version, agreement_signed_name: name, agreement_signed_at: new Date().toISOString(),
    agreement_signed_ip: ip, step_progress: { ...p, agreement_signed: true },
  }).eq('id', c.id);
  await admin.from('candidate_documents').delete().eq('candidate_id', c.id).eq('doc_type', 'signed_agreement');
  await admin.from('candidate_documents').insert({ candidate_id: c.id, doc_type: 'signed_agreement', storage_path: null, file_name: `Acuerdo ${version} · firmado por ${name}` });
  await refreshStatus(admin, c.id);
  await event(admin, c.id, profile.id, 'agreement_signed', `Versión ${version} · ${settings.llc_name} · IP ${ip ?? 'desconocida'}`);
  redirect(go(to, 'ok', 'Acuerdo firmado.'));
}

/* ------------------ ONBOARDING SPECIALIST / CEO ------------------ */

export async function setDocVerified(f: FormData) {
  const { profile } = await requireRole(['ceo', 'onboarding_specialist']);
  const to = backTo(f, '/onboarding');
  const id = t(f, 'candidateId'), docType = t(f, 'docType', 10), on = f.get('on') === '1';
  if (!UUID.test(id) || !['license', 'coi', 'w9'].includes(docType)) redirect(go(to, 'err', 'Datos inválidos.'));
  const admin = supabaseAdmin();
  const { data: doc } = await admin.from('candidate_documents').select('id').eq('candidate_id', id).eq('doc_type', docType)
    .is('purged_at', null).order('uploaded_at', { ascending: false }).limit(1).maybeSingle();
  if (!doc) redirect(go(to, 'err', 'Ese documento no está cargado.'));
  await admin.from('candidate_documents').update({ verified: on, verified_by: on ? profile.id : null }).eq('id', doc.id);
  const { data: c } = await admin.from('candidates').select('docs_verified').eq('id', id).maybeSingle();
  await admin.from('candidates').update({ docs_verified: { ...(c?.docs_verified ?? {}), [docType]: on } }).eq('id', id);
  await event(admin, id, profile.id, on ? 'doc_verified' : 'doc_unverified', `${DOC_LABEL[docType]} · ${profile.full_name}`);
  redirect(go(to, 'ok', on ? `${DOC_LABEL[docType]} verificado.` : `Verificación de ${DOC_LABEL[docType]} retirada.`));
}

async function purgeW9(admin: any, candidateId: string, actorId: string | null) {
  const { data: rows } = await admin.from('candidate_documents').select('id,storage_path').eq('candidate_id', candidateId).eq('doc_type', 'w9').is('purged_at', null);
  if (!rows?.length) return true;
  const ids = rows.map((r: any) => r.id);
  const paths = rows.map((r: any) => r.storage_path).filter(Boolean);
  const now = new Date().toISOString();
  if (paths.length) {
    const { error } = await admin.storage.from(BUCKET).remove(paths);
    if (error) {
      await admin.from('candidate_documents').update({ purge_after: now }).in('id', ids);
      await event(admin, candidateId, actorId, 'w9_purge_failed', 'No se pudo eliminar el W-9 del almacenamiento: reintenta la purga');
      return false;
    }
  }
  await admin.from('candidate_documents').update({ purged_at: now, purge_after: now, storage_path: null }).in('id', ids);
  await event(admin, candidateId, actorId, 'w9_purged', 'W-9 eliminado del almacenamiento tras el envío. Se conserva el registro de verificación y envío');
  return true;
}

export async function dispatchToFmo(f: FormData) {
  const { profile } = await requireRole(['ceo', 'onboarding_specialist']);
  const to = backTo(f, '/onboarding');
  const id = t(f, 'candidateId');
  if (!UUID.test(id)) redirect(go(to, 'err', 'Datos inválidos.'));
  const admin = supabaseAdmin();
  const { data: c } = await admin.from('candidates').select('*,profiles(full_name,email)').eq('id', id).maybeSingle();
  if (!c) redirect(go(to, 'err', 'Candidato no encontrado.'));
  if (c.status !== 'ready_for_review') redirect(go(to, 'err', 'El expediente aún no está listo para revisión.'));
  const v = c.docs_verified ?? {};
  if (!(v.license && v.coi && v.w9)) redirect(go(to, 'err', 'Verifica la licencia, el COI y el W-9 antes de despachar.'));

  const { data: st } = await admin.from('agency_settings').select('llc_name,business_address,fmo_name,fmo_contracting_email,ceo_email').eq('id', 1).maybeSingle();
  if (!st?.fmo_contracting_email) redirect(go(to, 'err', 'Configura el correo de contracting de la FMO en Configuración.'));

  // 1) [IA Packager] compila licencia + COI + W-9 y redacta el correo formal
  const { data: docs } = await admin.from('candidate_documents').select('doc_type,storage_path,file_name')
    .eq('candidate_id', id).in('doc_type', ['license', 'coi', 'w9']).is('purged_at', null);
  const attachments: { filename: string; content: string }[] = [];
  for (const type of ['license', 'coi', 'w9']) {
    const d = (docs ?? []).find((x: any) => x.doc_type === type && x.storage_path);
    if (!d) redirect(go(to, 'err', `Falta el archivo de ${DOC_LABEL[type]}.`));
    const { data: blob, error } = await admin.storage.from(BUCKET).download(d.storage_path);
    if (error || !blob) redirect(go(to, 'err', `No se pudo leer ${DOC_LABEL[type]}.`));
    attachments.push({ filename: `${DOC_LABEL[type].replace(/[^A-Za-z0-9]+/g, '_')}_${d.file_name.replace(/[^A-Za-z0-9._-]/g, '_')}`, content: Buffer.from(await blob.arrayBuffer()).toString('base64') });
  }
  const name: string = c.profiles?.full_name ?? 'Candidate';
  const intro = await draftContractingIntro({ candidate: name, llc: st.llc_name, fmo: st.fmo_name ?? null });
  const signedAt = c.agreement_signed_at ? new Date(c.agreement_signed_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—';
  const facts = [
    `Agent: ${name}`, `Email: ${c.profiles?.email ?? '—'}`, `NPN: ${c.npn ?? '—'}`,
    `Resident license state: ${c.license_state ?? '—'}`, `License expiration: ${c.license_expiration ?? '—'}`,
    'E&O: certificate of insurance (COI) attached', 'W-9: attached',
    `Independent Contractor Agreement: ${c.agreement_version ?? '—'}, signed by ${c.agreement_signed_name ?? '—'} on ${signedAt}`,
    'Requested carriers: National Life Group / LSW', `Submitted by: ${profile.full_name}`,
  ];
  const text = `Hello,\n\n${intro}\n\n${facts.join('\n')}\n\nPlease let us know if anything else is required to complete the appointment.\n\nBest regards,\n${profile.full_name}\n${st.llc_name}\n${st.business_address}`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#111"><p>Hello,</p><p>${esc(intro)}</p><ul>${facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p>Please let us know if anything else is required to complete the appointment.</p><p>Best regards,<br/>${esc(profile.full_name)}<br/>${esc(st.llc_name)}<br/>${esc(st.business_address)}</p></div>`;
  await event(admin, id, profile.id, 'packager_compiled', 'Paquete compilado: licencia + COI + W-9 y correo formal redactado');

  const sent = await sendRaw({
    to: st.fmo_contracting_email, subject: `Contracting request: ${name} (NPN ${c.npn ?? 'pending'})`,
    text, html, attachments, replyTo: st.ceo_email, cc: st.ceo_email ? [st.ceo_email] : undefined,
  });
  if (!sent.ok) {
    await event(admin, id, profile.id, 'fmo_email_failed', `Resend respondió ${sent.status ?? 'sin respuesta'}`);
    redirect(go(to, 'err', 'No se pudo enviar el correo a la FMO. El expediente y el W-9 siguen intactos; revisa Resend e inténtalo de nuevo.'));
  }
  await event(admin, id, profile.id, 'fmo_email_sent', `Correo enviado a ${st.fmo_contracting_email} (Resend ${sent.id ?? ''})`);

  // 2) [Comms Engine] confirmación al candidato
  const first = name.split(' ')[0];
  const body = `Hola ${first},\n\nRevisamos tu expediente (licencia, E&O, W-9 y acuerdo) y lo enviamos a nuestra FMO para tu contracting con National Life Group / LSW.\n\nQué sigue:\n1. La FMO o la aseguradora pueden pedirte pasos adicionales (por ejemplo, firmas electrónicas). Respóndelos cuanto antes.\n2. Cuando tu appointment esté activo te avisaremos y empezarás a recibir leads.\n3. Por seguridad, eliminamos tu W-9 de nuestro almacenamiento una vez enviado.\n\nGracias,\n${st.llc_name}\n${st.business_address}`;
  const conf = await sendRaw({ to: c.profiles?.email, subject: 'Tu expediente fue enviado a la FMO', text: body, replyTo: st.ceo_email });
  await event(admin, id, profile.id, conf.ok ? 'candidate_notified' : 'candidate_notify_failed', conf.ok ? `Correo de confirmación enviado a ${c.profiles?.email}` : 'No se pudo enviar la confirmación al candidato');

  // 3) [Dashboard Sync] estado + 4) purga del W-9
  await admin.from('candidates').update({ status: 'sent_to_fmo', fmo_dispatched_at: new Date().toISOString() }).eq('id', id);
  await event(admin, id, profile.id, 'status_sent_to_fmo', 'Estado: Contracting enviado a FMO');
  const purged = await purgeW9(admin, id, profile.id);
  redirect(go(to, 'ok', purged ? 'Paquete enviado a la FMO y W-9 eliminado del almacenamiento.' : 'Paquete enviado a la FMO, pero el W-9 no se pudo eliminar: reintenta la purga.'));
}

export async function retryPurge(f: FormData) {
  const { profile } = await requireRole(['ceo', 'onboarding_specialist']);
  const to = backTo(f, '/onboarding');
  const id = t(f, 'candidateId');
  if (!UUID.test(id)) redirect(go(to, 'err', 'Datos inválidos.'));
  const ok = await purgeW9(supabaseAdmin(), id, profile.id);
  redirect(go(to, ok ? 'ok' : 'err', ok ? 'W-9 eliminado.' : 'La purga volvió a fallar.'));
}

export async function markActive(f: FormData) {
  const { profile } = await requireRole(['ceo', 'onboarding_specialist']);
  const to = backTo(f, '/onboarding');
  const id = t(f, 'candidateId');
  if (!UUID.test(id)) redirect(go(to, 'err', 'Datos inválidos.'));
  const admin = supabaseAdmin();
  const { data: c } = await admin.from('candidates').select('*').eq('id', id).maybeSingle();
  if (!c || c.status !== 'sent_to_fmo') redirect(go(to, 'err', 'Primero debe estar enviado a la FMO.'));
  const { data: st } = await admin.from('agency_settings').select('default_agent_comp_level').eq('id', 1).maybeSingle();
  const { data: exists } = await admin.from('agents').select('id').eq('profile_id', c.profile_id).maybeSingle();
  if (!exists) {
    await admin.from('agents').insert({
      profile_id: c.profile_id, npn: c.npn, license_state: c.license_state, license_expiration: c.license_expiration,
      comp_level: st?.default_agent_comp_level ?? 75, status: 'active', round_robin_active: true,
    });
  }
  await admin.from('profiles').update({ role: 'agent' }).eq('id', c.profile_id); // el candidato pasa a la vista de Agente
  await admin.from('candidates').update({ status: 'appointment_active' }).eq('id', id);
  await event(admin, id, profile.id, 'appointment_active', 'Appointment activo: agente creado y habilitado en la sub-agencia y el reparto de leads');
  redirect(go(to, 'ok', 'Appointment activo: ya aparece en la sub-agencia y en el reparto de leads.'));
}
