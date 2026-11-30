import { requireRole } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import Agreement from '@/components/Agreement';
import { etToday } from '@/lib/kpi';
import { STATUS_LABEL, STATUS_TONE, hasLicense, u2 } from '@/lib/onboarding';
import { saveProgress, signAgreement, startCourse, uploadDocument } from '@/app/actions/onboarding';

export const dynamic = 'force-dynamic';
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const btn = 'h-10 rounded-lg border border-emerald-500 bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700';
const link = 'inline-flex h-10 items-center rounded-lg border border-emerald-500 bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700';
const ghost = 'inline-flex h-10 items-center rounded-lg border border-slate-600 px-4 text-sm text-slate-100 hover:bg-slate-800';

function Step({ n, title, lock, done, children }: { n: number; title: string; lock?: boolean; done?: boolean; children?: React.ReactNode }) {
  return (
    <section className={`rounded-xl border p-4 ${done ? 'border-emerald-800 bg-emerald-950/30' : 'border-slate-800 bg-slate-900/60'} ${lock ? 'opacity-60' : ''}`}>
      <div className="mb-3 flex items-center gap-3">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs ${done ? 'bg-emerald-500 text-black' : 'bg-slate-700 text-slate-200'}`}>{done ? '✓' : lock ? '🔒' : n}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      {lock ? <p className="text-xs text-slate-400">Se desbloquea al completar el paso anterior.</p> : children}
    </section>
  );
}
const Upload = ({ docType, label, children }: { docType: string; label: string; children?: React.ReactNode }) => (
  <form action={uploadDocument} className="space-y-3">
    <input type="hidden" name="docType" value={docType} />
    {children}
    <input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png"
      className="block w-full text-sm text-slate-200 file:mr-3 file:h-10 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-700 file:px-4 file:text-sm file:text-white" />
    <p className="text-[11px] text-slate-400">PDF, JPG o PNG · máximo 8 MB</p>
    <button className={btn}>{label}</button>
  </form>
);
const Done = ({ d }: { d?: any }) => d ? <p className="mb-3 text-xs text-emerald-300">✓ {d.file_name}{d.verified ? ' · verificado por el equipo' : ' · pendiente de revisión'}</p> : null;

export default async function CandidatePage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb, user, profile } = await requireRole(['candidate']);
  const sp = await searchParams;
  const [{ data: c }, { data: s }] = await Promise.all([
    sb.from('candidates').select('*').eq('profile_id', user.id).maybeSingle(),
    // Solo las columnas que el candidato necesita (sin tu nivel de comisión, gasto ni reglas)
    supabaseAdmin().from('agency_settings')
      .select('llc_name,contract_version,commission_tiers,default_agent_comp_level,class_schedule,pre_licensing_url,qa_zoom_url,eo_partner_url,ce_partner_url')
      .eq('id', 1).maybeSingle(),
  ]);
  const banners = (
    <>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}
    </>
  );
  if (!c) return <div className="space-y-4">{banners}<section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">Hola, {profile.full_name}. Tu expediente aún no está creado: avisa al equipo para que lo configure.</section></div>;

  const { data: docsAll } = await sb.from('candidate_documents').select('doc_type,file_name,verified,purged_at').eq('candidate_id', c.id);
  const doc = (t: string) => (docsAll ?? []).find((d: any) => d.doc_type === t && !d.purged_at);
  const p = c.step_progress ?? {};
  const lic = hasLicense(c);
  const locked = !(c.status === 'in_progress' || c.status === 'ready_for_review');
  const days = c.license_expiration ? Math.ceil((new Date(c.license_expiration + 'T12:00:00Z').getTime() - Date.now()) / 86400000) : null;
  const classes = String(s?.class_schedule ?? '').split('\n').filter(Boolean);
  const ext = (u?: string | null, label = '') => u
    ? <a href={u} target="_blank" rel="noopener noreferrer" className={link}>{label}</a>
    : <span className="text-xs text-amber-300">El equipo aún no configuró este enlace.</span>;
  const u2ok = u2(p);

  return (
    <div className="max-w-3xl space-y-4">
      {banners}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">Hola, {profile.full_name.split(' ')[0]}</h1>
        <span className={`rounded-full px-3 py-1 text-xs ${STATUS_TONE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
      </div>
      {locked && <p className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-200">Tu expediente ya fue enviado. Ya no puedes modificarlo; te avisaremos cuando tu appointment esté activo.</p>}

      {!lic && (
        <>
          <p className="font-mono text-[11px] tracking-widest text-slate-400">INCUBADORA · RUTA SIN LICENCIA</p>
          <Step n={1} title="Curso Pre-Licensing y clases en vivo" done={!!p.course_started}>
            <div className="mb-3 flex flex-wrap gap-2">{ext(s?.pre_licensing_url, 'Ir al curso Pre-Licensing')}{ext(s?.qa_zoom_url, 'Acceso a Zoom (Q&A y clases)')}</div>
            {classes.length > 0 && <ul className="mb-3 space-y-1 text-sm text-slate-300">{classes.map((x) => <li key={x} className="border-t border-slate-800 py-1.5">{x}</li>)}</ul>}
            {!p.course_started && !locked && <form action={startCourse}><button className={btn}>Ya inicié el curso</button></form>}
          </Step>
          <Step n={2} title="Tu progreso: simulador, examen estatal y huellas" lock={!p.course_started} done={u2ok}>
            <form action={saveProgress} className="space-y-3">
              <label className="block text-xs text-slate-300">Puntaje del simulador (%), mínimo 80 para seguir
                <input name="simulator_score" type="number" min="0" max="100" required defaultValue={p.simulator_score ?? 0} className={`${field} mt-1.5`} /></label>
              <label className="flex items-center gap-3 text-sm text-slate-200"><input type="checkbox" name="state_exam_passed" defaultChecked={!!p.state_exam_passed} className="h-5 w-5 accent-emerald-500" />Aprobé el examen estatal</label>
              <label className="flex items-center gap-3 text-sm text-slate-200"><input type="checkbox" name="fingerprints_done" defaultChecked={!!p.fingerprints_done} className="h-5 w-5 accent-emerald-500" />Completé huellas y aplicación estatal</label>
              <p className="text-[11px] text-slate-400">El examen solo cuenta con simulador de 80% o más, y las huellas después del examen.</p>
              {!locked && <button className={btn}>Guardar progreso</button>}
            </form>
          </Step>
          <Step n={3} title="Sube tu licencia aprobada y tu NPN" lock={!u2ok}>
            <Upload docType="license" label="Subir licencia">
              <input name="npn" required inputMode="numeric" placeholder="NPN (5 a 10 dígitos)" className={field} />
              <div className="grid grid-cols-2 gap-3"><input name="license_state" required maxLength={2} placeholder="Estado (FL)" className={`${field} uppercase`} /><input name="license_expiration" type="date" required min={etToday()} className={field} /></div>
            </Upload>
          </Step>
          <Step n={4} title="Ruta de Contracting" lock />
        </>
      )}

      {lic && (
        <>
          <p className="font-mono text-[11px] tracking-widest text-slate-400">FAST-TRACK CONTRACTING</p>
          <Step n={1} title="Licencia, NPN y vencimiento" done={!!p.license_uploaded}>
            <Done d={doc('license')} />
            {c.npn && <p className="mb-3 text-xs text-slate-300">NPN {c.npn} · {c.license_state} · vence {c.license_expiration}</p>}
            {days !== null && days < 60 && (
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-700 bg-amber-950 p-3 text-sm text-amber-200">
                <span>{days < 0 ? 'Tu licencia está vencida.' : `Tu licencia vence en ${days} días.`} Renueva con nuestro partner.</span>{ext(s?.ce_partner_url, 'Partner de Continuing Education (CE)')}
              </div>
            )}
            {!locked && (
              <Upload docType="license" label={p.license_uploaded ? 'Reemplazar licencia' : 'Subir licencia'}>
                <input name="npn" required inputMode="numeric" defaultValue={c.npn ?? ''} placeholder="NPN (5 a 10 dígitos)" className={field} />
                <div className="grid grid-cols-2 gap-3"><input name="license_state" required maxLength={2} defaultValue={c.license_state ?? ''} placeholder="Estado (FL)" className={`${field} uppercase`} /><input name="license_expiration" type="date" required min={etToday()} defaultValue={c.license_expiration ?? ''} className={field} /></div>
              </Upload>
            )}
          </Step>
          <Step n={2} title="E&O (seguro de responsabilidad)" lock={!p.license_uploaded} done={!!p.eo_uploaded}>
            <Done d={doc('coi')} />
            <div className="mb-3">{ext(s?.eo_partner_url, 'Adquirir E&O con nuestro partner')}</div>
            {!locked && <Upload docType="coi" label={p.eo_uploaded ? 'Reemplazar COI' : 'Subir COI'} />}
          </Step>
          <Step n={3} title="W-9 y Acuerdo de Contratista Independiente" lock={!p.eo_uploaded} done={!!(p.w9_uploaded && p.agreement_signed)}>
            <Done d={doc('w9')} />
            {!locked && <Upload docType="w9" label={p.w9_uploaded ? 'Reemplazar W-9' : 'Subir W-9'} />}
            <p className="mb-4 mt-2 text-[11px] text-slate-400">Tu W-9 se elimina de nuestro almacenamiento una vez enviado a la FMO.</p>
            {p.w9_uploaded && (
              <>
                <div className="mb-3 max-h-64 overflow-auto rounded-lg border border-slate-700 bg-slate-950 p-3"><Agreement s={s} /></div>
                {p.agreement_signed ? (
                  <p className="text-xs text-emerald-300">✓ Firmado por {c.agreement_signed_name} · versión {c.agreement_version} · {c.agreement_signed_at ? new Date(c.agreement_signed_at).toLocaleString('es-US', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</p>
                ) : !locked && (
                  <form action={signAgreement} className="space-y-3">
                    <label className="flex items-start gap-3 text-sm text-slate-200"><input type="checkbox" name="agree" required className="mt-0.5 h-5 w-5 accent-emerald-500" />He leído y acepto los términos del acuerdo.</label>
                    <input name="signature" required placeholder="Escribe tu nombre completo para firmar" className={field} />
                    <button className={btn}>Firmar acuerdo</button>
                    <p className="text-[11px] text-slate-400">Se registran tu nombre, la fecha y hora exactas, tu IP y la versión del acuerdo.</p>
                  </form>
                )}
              </>
            )}
          </Step>
        </>
      )}
      <p className="text-sm text-slate-300">{({
        in_progress: 'Completa los pasos para enviar tu expediente a revisión.',
        ready_for_review: '✓ Tu expediente está en revisión del equipo de onboarding.',
        sent_to_fmo: '✓ Tu contracting fue enviado a la FMO. Te avisaremos al activarse tu appointment.',
        appointment_active: '🎉 Tu appointment está activo.',
      } as Record<string, string>)[c.status]}</p>
      <span className="hidden">{ghost}</span>
    </div>
  );
}
