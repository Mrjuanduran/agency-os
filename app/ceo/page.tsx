import Link from 'next/link';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const when = (d: string) =>
  new Date(d).toLocaleString('es-US', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/New_York' });

export default async function CeoHome() {
  const { sb } = await requireRole(['ceo']);
  const [leads, agents, consents] = await Promise.all([
    sb.from('leads').select('id', { count: 'exact', head: true }),
    sb.from('agents').select('id', { count: 'exact', head: true }),
    sb.from('consent_logs').select('id', { count: 'exact', head: true }),
  ]);
  const { data: recent } = await sb.from('leads')
    .select('id,full_name,email,lead_type,stage,created_at,unsubscribed,assigned_agent_id')
    .order('created_at', { ascending: false }).limit(10);
  const { data: ag } = await sb.from('agents').select('id,npn,profiles(full_name)');
  const names = new Map<string, string>((ag ?? []).map((a: any) => [a.id, a.profiles?.full_name ?? `NPN ${a.npn ?? '—'}`]));

  const stats: [string, number | null][] = [['Leads', leads.count], ['Agentes', agents.count], ['Consentimientos registrados', consents.count]];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(([t, v]) => (
          <div key={t} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">{t}</div>
            <div className="mt-2 font-mono text-3xl font-semibold text-emerald-300">{v ?? '—'}</div>
          </div>
        ))}
      </div>
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="mb-3 text-sm font-semibold">Últimos leads</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] table-fixed text-sm">
            <colgroup><col style={{ width: 220 }} /><col style={{ width: 110 }} /><col style={{ width: 170 }} /><col style={{ width: 200 }} /><col style={{ width: 130 }} /></colgroup>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                {['Lead', 'Tipo', 'Etapa', 'Agente', 'Creado (ET)'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {(recent ?? []).map((l: any) => (
                <tr key={l.id} className="border-t border-slate-800">
                  <td className="truncate py-3 pr-3"><Link href={`/ceo/crm/${l.id}`} className="block truncate font-medium text-emerald-300 hover:underline">{l.full_name}</Link><div className="truncate text-xs text-slate-500">{l.email}{l.unsubscribed ? ' · baja' : ''}</div></td>
                  <td className="py-3 pr-3 text-xs">{l.lead_type === 'client' ? 'Cliente' : 'Reclutamiento'}</td>
                  <td className="truncate py-3 pr-3 text-xs">{l.stage}</td>
                  <td className="truncate py-3 pr-3 text-xs">{l.assigned_agent_id ? names.get(l.assigned_agent_id) ?? '—' : 'Sin asignar'}</td>
                  <td className="py-3 font-mono text-xs text-slate-400">{when(l.created_at)}</td>
                </tr>
              ))}
              {!recent?.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Todavía no hay leads.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
