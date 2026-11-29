import Link from 'next/link';
import { licenseChip } from '@/lib/kpi';
import { fmtDate } from '@/lib/crm';
import { DOC_LABEL, STATUS_LABEL, STATUS_TONE, hasLicense, u2 } from '@/lib/onboarding';
import { dispatchToFmo, markActive, retryPurge, setDocVerified } from '@/app/actions/onboarding';

const days = (exp: string | null) => (exp ? Math.ceil((new Date(exp + 'T12:00:00Z').getTime() - Date.now()) / 86400000) : null);
const sbtn = 'h-9 rounded-md border border-slate-600 px-3 text-xs text-slate-100 hover:bg-slate-800';

export default async function OnboardingQueue({ sb, base, sp }: { sb: any; base: string; sp: { t?: string; ok?: string; err?: string } }) {
  const [{ data: cands }, { data: st }, { data: evs }] = await Promise.all([
    sb.from('candidates').select('id,track,status,npn,license_state,license_expiration,step_progress,docs_verified,agreement_version,agreement_signed_name,agreement_signed_at,fmo_dispatched_at,created_at,profiles(full_name,email),candidate_documents(id,doc_type,file_name,verified,uploaded_at,purged_at,purge_after)').order('created_at', { ascending: false }),
    sb.from('agency_settings').select('fmo_contracting_email').eq('id', 1).maybeSingle(),
    sb.from('onboarding_events').select('candidate_id,event,detail,created_at').order('created_at', { ascending: false }).limit(300),
  ]);
  const tab = sp.t === 'unlic' ? 'unlic' : 'lic';
  const all = cands ?? [];
  const list = all.filter((c: any) => (tab === 'lic' ? hasLicense(c) : !hasLicense(c)));
  const nLic = all.filter((c: any) => hasLicense(c)).length;
  const ret = `${base}?t=${tab}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Cola de candidatos</h1>
        <div className="flex rounded-lg border border-slate-700 p-0.5 text-sm">
          {([['lic', `Con licencia · ${nLic}`], ['unlic', `Sin licencia · ${all.length - nLic}`]] as const).map(([k, l]) => (
            <Link key={k} href={`${base}?t=${k}`} className={`flex h-9 items-center rounded-md px-3 ${tab === k ? 'bg-slate-700 text-white' : 'text-slate-300'}`}>{l}</Link>
          ))}
        </div>
      </div>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}

      {list.map((c: any) => {
        const docs = c.candidate_documents ?? [];
        const latest = (t: string) => docs.filter((d: any) => d.doc_type === t && !d.purged_at).sort((a: any, b: any) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))[0];
        const v = c.docs_verified ?? {};
        const d = days(c.license_expiration);
        const [lc, lt] = licenseChip(c.license_expiration);
        const ready = c.status === 'ready_for_review' && v.license && v.coi && v.w9;
        const evt = (evs ?? []).filter((e: any) => e.candidate_id === c.id).slice(0, 12);
        const w9 = docs.find((x: any) => x.doc_type === 'w9');
        const steps = [c.step_progress?.course_started, u2(c.step_progress), c.step_progress?.license_uploaded].filter(Boolean).length;
        return (
          <section key={c.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="mr-auto min-w-0"><div className="truncate font-semibold">{c.profiles?.full_name ?? '—'}</div><div className="truncate text-xs text-slate-400">{c.profiles?.email}</div></div>
              {c.license_expiration && <span className={`rounded-full px-2.5 py-1 text-[11px] ${lt}`}>{lc}</span>}
              <span className={`rounded-full px-2.5 py-1 text-[11px] ${STATUS_TONE[c.status]}`}>{STATUS_LABEL[c.status]}</span>
            </div>

            {hasLicense(c) ? (
              <>
                {d !== null && d < 60 && <p className="mb-3 rounded-lg border border-amber-700 bg-amber-950 p-2.5 text-xs text-amber-200">Alerta CE: {d < 0 ? 'licencia vencida' : `la licencia vence en ${d} días`}. Recuérdale al candidato renovar con el partner de CE.</p>}
                <div className="grid gap-2 sm:grid-cols-3">
                  {(['license', 'coi', 'w9'] as const).map((t) => {
                    const doc = latest(t);
                    const purged = t === 'w9' && w9?.purged_at;
                    return (
                      <div key={t} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                        <div className="text-[11px] font-medium text-slate-300">{DOC_LABEL[t]}{t === 'license' && c.npn ? ` · NPN ${c.npn}` : ''}</div>
                        {doc ? <a href={`/api/onboarding/doc?id=${doc.id}`} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-xs text-emerald-300 hover:underline">{doc.file_name}</a>
                          : <div className="mt-1 text-xs text-slate-400">{purged ? 'Eliminado tras el envío a la FMO' : 'Sin cargar'}</div>}
                        <div className="mt-2 text-[11px]">{v[t] ? <span className="text-emerald-300">✓ Verificado</span> : <span className="text-slate-400">Sin verificar</span>}</div>
                        {doc && ['in_progress', 'ready_for_review'].includes(c.status) && (
                          <form action={setDocVerified} className="mt-2">
                            <input type="hidden" name="candidateId" value={c.id} /><input type="hidden" name="docType" value={t} /><input type="hidden" name="returnTo" value={ret} />
                            <input type="hidden" name="on" value={v[t] ? '0' : '1'} />
                            <button className={sbtn}>{v[t] ? 'Quitar verificación' : 'Marcar verificado'}</button>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-300">Acuerdo 1099: {c.agreement_signed_name ? `firmado por ${c.agreement_signed_name} · versión ${c.agreement_version} · ${fmtDate(c.agreement_signed_at)}` : 'pendiente de firma'}</p>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {(c.status === 'in_progress' || c.status === 'ready_for_review') && (
                    <form action={dispatchToFmo}>
                      <input type="hidden" name="candidateId" value={c.id} /><input type="hidden" name="returnTo" value={ret} />
                      <button disabled={!ready} className="h-11 rounded-lg border border-emerald-500 bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">Aprobar y despachar paquete a FMO</button>
                    </form>
                  )}
                  {c.status === 'sent_to_fmo' && (
                    <form action={markActive}>
                      <input type="hidden" name="candidateId" value={c.id} /><input type="hidden" name="returnTo" value={ret} />
                      <button className="h-11 rounded-lg border border-emerald-500 bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700">Marcar appointment activo</button>
                    </form>
                  )}
                  {w9 && !w9.purged_at && c.status !== 'in_progress' && c.status !== 'ready_for_review' && (
                    <form action={retryPurge}><input type="hidden" name="candidateId" value={c.id} /><input type="hidden" name="returnTo" value={ret} /><button className={sbtn}>Reintentar purga del W-9</button></form>
                  )}
                </div>
                {(c.status === 'in_progress' || c.status === 'ready_for_review') && (
                  <p className="mt-2 text-[11px] text-slate-400">
                    {c.status === 'in_progress' ? 'El candidato aún no completa licencia, E&O, W-9 y acuerdo.' : ready ? `Se enviará a ${st?.fmo_contracting_email ?? 'la FMO (configura su correo en Configuración)'} y el W-9 se eliminará del almacenamiento.` : 'Verifica los tres documentos para habilitar el despacho.'}
                  </p>
                )}
              </>
            ) : (
              <div>
                <p className="mb-2 text-sm text-slate-300">Incubadora: {steps}/3 pasos completados (curso → examen y huellas → licencia). Simulador: {c.step_progress?.simulator_score ?? 0}%.</p>
                <div className="h-2 rounded-full bg-slate-800"><div className="h-2 rounded-full bg-violet-500" style={{ width: `${(steps / 3) * 100}%` }} /></div>
              </div>
            )}

            <details className="mt-3">
              <summary className="cursor-pointer text-xs text-emerald-300">Historial de automatización ({evt.length})</summary>
              <ul className="mt-2 space-y-1.5 text-xs">
                {evt.map((e: any, i: number) => <li key={i} className="flex gap-3 border-t border-slate-800 pt-1.5"><span className="shrink-0 font-mono text-slate-400">{fmtDate(e.created_at)}</span><span className="text-slate-200">{e.detail ?? e.event}</span></li>)}
                {!evt.length && <li className="text-slate-400">Sin actividad todavía.</li>}
              </ul>
            </details>
          </section>
        );
      })}
      {!list.length && <p className="rounded-xl border border-slate-800 p-6 text-center text-sm text-slate-300">No hay candidatos en esta lista. Crea candidatos en “Equipo y accesos” (solo el CEO).</p>}
    </div>
  );
}
