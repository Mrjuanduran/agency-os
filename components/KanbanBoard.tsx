'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { moveStage } from '@/app/actions/crm';
import { STAGES, STAGE_DOT, STAGE_TEXT, ago } from '@/lib/crm';
import ScoreBadge from './ScoreBadge';

export default function KanbanBoard({ leads: initial, counts, listHref, base, names }: {
  leads: any[]; counts: Record<string, number>; listHref: string; base: string; names: Record<string, string>;
}) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [over, setOver] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ id: string; stage: string; name: string; required: boolean } | null>(null);
  const [ap, setAp] = useState('');
  const [msg, setMsg] = useState('');
  const [, start] = useTransition();
  useEffect(() => setLeads(initial), [initial]);

  function doMove(id: string, stage: string, premium?: number) {
    const prev = leads;
    setLeads((ls) => ls.map((x) => (x.id === id ? { ...x, stage, annualized_premium: premium ?? x.annualized_premium } : x)));
    setMsg('');
    start(async () => {
      const r = await moveStage(id, stage, premium ?? null);
      if (!r.ok) { setLeads(prev); setMsg(r.error ?? 'No se pudo mover el lead.'); } else router.refresh();
    });
  }
  function request(id: string, stage: string) {
    const l = leads.find((x) => x.id === id);
    if (!l || l.stage === stage) return;
    if (l.lead_type === 'client' && (stage === 'Póliza Emitida' || stage === 'Aplicación Enviada') && !(Number(l.annualized_premium) > 0)) {
      setAsk({ id, stage, name: l.full_name, required: stage === 'Póliza Emitida' }); setAp(''); return;
    }
    doMove(id, stage);
  }

  return (
    <div>
      {msg && <p role="alert" className="mb-3 rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{msg}</p>}
      <div className="overflow-x-auto pb-2">
        <div className="flex snap-x gap-3 xl:grid xl:grid-cols-6">
          {STAGES.map((s) => {
            const col = leads.filter((l) => l.stage === s).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.created_at.localeCompare(a.created_at));
            return (
              <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); request(e.dataTransfer.getData('text/plain'), s); }}
                className={`min-h-[180px] w-[82vw] shrink-0 snap-start sm:w-72 xl:w-auto xl:min-w-0 rounded-xl border p-2 transition-colors ${over === s ? 'border-gold bg-accent/10' : 'border-slate-800 bg-slate-950/60'}`}>
                <div className="mb-2 flex items-center justify-between px-1 text-xs">
                  <span className={`flex items-center gap-1.5 font-medium ${STAGE_TEXT[s]}`}><i className={`h-2 w-2 rounded-full ${STAGE_DOT[s]}`} />{s}</span>
                  <span className="font-mono text-slate-400">{counts[s] ?? col.length}</span>
                </div>
                <div className="space-y-2">
                  {col.map((l) => (
                    <div key={l.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)} onClick={() => router.push(`${base}/${l.id}`)}
                      className="cursor-grab rounded-lg border border-slate-800 bg-slate-900 p-3 hover:border-gold active:cursor-grabbing">
                      <b className="block truncate text-sm">{l.full_name}</b>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <ScoreBadge label={l.score_label} score={l.score} />
                        <span className={`px-2 py-0.5 font-mono text-[11px] ${l.lead_type === 'client' ? 'bg-accent/10 text-accent' : 'border border-slate-600 text-slate-300'}`}>{l.lead_type === 'client' ? 'IUL/LB' : 'RECLUT.'}</span>
                        {l.dup_of && <span className="bg-red-500/15 px-2 py-0.5 text-[11px] text-red-300">Posible duplicado</span>}
                      </div>
                      <div className="mt-1.5 truncate text-xs text-slate-400">{[l.state, l.age ? `${l.age} años` : null, l.qualification_data?.budget_label].filter(Boolean).join(' · ') || '—'}</div>
                      <div className="mt-1.5 flex justify-between text-xs text-slate-400"><span className="truncate">{l.assigned_agent_id ? names[l.assigned_agent_id] ?? '—' : 'Sin asignar'}</span><span className="shrink-0 pl-2">{ago(l.created_at)}</span></div>
                      <div className="mt-2 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => router.push(`${base}/${l.id}#correo`)} className="h-7 rounded-md border border-slate-600 px-2 text-xs text-slate-200 hover:bg-slate-800">Escribir</button>
                        <button type="button" onClick={() => router.push(`${base}/${l.id}#contacto`)} className="h-7 rounded-md border border-slate-600 px-2 text-xs text-slate-200 hover:bg-slate-800">Llamar</button>
                        <select aria-label={`Mover a ${l.full_name}`} value={l.stage} onChange={(e) => request(l.id, e.target.value)} className="h-7 min-w-0 flex-1 basis-24 rounded-md border border-slate-600 bg-slate-900 px-1 text-xs text-slate-200">
                          {STAGES.map((x) => <option key={x}>{x}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                  {(counts[s] ?? 0) > col.length && <a href={`${listHref}&stage=${encodeURIComponent(s)}`} className="block rounded-lg border border-slate-700 p-2 text-center text-xs text-accent hover:underline">Ver los {counts[s]}</a>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-400">Arrastra una tarjeta a otra columna, o usa el selector de la tarjeta en el celular. Los leads de mayor puntaje aparecen primero.</p>

      {ask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-5">
            <h3 className="text-sm font-semibold text-slate-100">{ask.stage}: {ask.name}</h3>
            <p className="mt-1 text-xs text-slate-300">{ask.required ? 'Indica la prima anualizada (AP) para registrar la póliza en KPIs y overrides.' : 'Si ya conoces la prima anualizada (AP), regístrala para que cuente en el pipeline de underwriting.'}</p>
            <input autoFocus type="number" min="0" step="0.01" value={ap} onChange={(e) => setAp(e.target.value)} placeholder="Ej. 6000" className="mt-3 h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100" />
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={ask.required && !(Number(ap) > 0)} onClick={() => { const a = ask; setAsk(null); doMove(a.id, a.stage, Number(ap) > 0 ? Number(ap) : undefined); }}
                className="btn-gold h-10 px-4">Mover</button>
              {!ask.required && <button type="button" onClick={() => { const a = ask; setAsk(null); doMove(a.id, a.stage); }} className="h-10 rounded-lg border border-slate-600 px-4 text-sm text-slate-100">Mover sin AP</button>}
              <button type="button" onClick={() => setAsk(null)} className="h-10 rounded-lg border border-slate-600 px-4 text-sm text-slate-300">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
