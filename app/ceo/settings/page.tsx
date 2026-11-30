import { requireRole } from '@/lib/auth';
import { rescoreAll, saveScoring, saveSettings } from '@/app/actions/team';
import { mergeRules } from '@/lib/scoring';

export const dynamic = 'force-dynamic';
const field = 'h-10 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-400';
const lab = 'mb-1.5 block text-xs font-medium text-slate-300';

function F({ name, label, v, type = 'text', ph, hint, step }: { name: string; label: string; v: any; type?: string; ph?: string; hint?: string; step?: string }) {
  return (
    <div><label htmlFor={name} className={lab}>{label}</label>
      <input id={name} name={name} type={type} step={step} defaultValue={v ?? ''} placeholder={ph} className={field} />
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}</div>
  );
}
const Card = ({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) => (
  <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
    <h2 className="text-sm font-semibold">{title}</h2>{sub && <p className="mb-3 mt-1 text-xs text-slate-400">{sub}</p>}
    <div className="mt-3 grid gap-4 sm:grid-cols-2">{children}</div>
  </section>
);

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { sb } = await requireRole(['ceo']);
  const sp = await searchParams;
  const { data: s } = await sb.from('agency_settings').select('*').eq('id', 1).maybeSingle();
  const x: any = s ?? {};
  const rules = mergeRules(x.scoring_rules);
  return (
    <div className="max-w-4xl space-y-5">
    <form action={saveSettings} className="space-y-5">
      <div><h1 className="text-xl font-semibold">Configuración</h1><p className="mt-1 text-sm text-slate-300">Estos datos alimentan las páginas legales, el pie de los correos, el portal de candidatos y los cálculos de comisiones.</p></div>
      {sp.ok && <p role="status" className="rounded-lg border border-emerald-900 bg-emerald-950 p-3 text-sm text-emerald-300">{sp.ok}</p>}
      {sp.err && <p role="alert" className="rounded-lg border border-red-900 bg-red-950 p-3 text-sm text-red-300">{sp.err}</p>}

      <Card title="Datos de la LLC" sub="Aparecen en el pie de cada correo y en las páginas de Privacidad, Términos y Divulgaciones.">
        <F name="llc_name" label="Nombre legal de la LLC" v={x.llc_name} />
        <F name="business_address" label="Dirección comercial" v={x.business_address} />
        <F name="ceo_email" label="Correo del CEO (respuestas a los leads)" v={x.ceo_email} type="email" />
        <F name="fmo_name" label="Nombre de la FMO" v={x.fmo_name} />
        <F name="fmo_contracting_email" label="Correo de contracting de la FMO" v={x.fmo_contracting_email} type="email" />
        <F name="contract_version" label="Versión del Acuerdo 1099" v={x.contract_version} />
      </Card>
      <Card title="Comisiones" sub="Las pólizas en underwriting se recalculan al cambiar estos niveles; las emitidas conservan el nivel con que se emitieron.">
        <F name="ceo_comp_level" label="Tu nivel de contrato (%)" v={x.ceo_comp_level} type="number" step="0.5" />
        <F name="default_agent_comp_level" label="Nivel inicial de un agente nuevo (%)" v={x.default_agent_comp_level} type="number" step="0.5" />
        <div className="sm:col-span-2"><label htmlFor="commission_tiers" className={lab}>Tabla de ascensos (JSON)</label>
          <textarea id="commission_tiers" name="commission_tiers" rows={6} defaultValue={JSON.stringify(x.commission_tiers ?? [], null, 2)} className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-slate-100" /></div>
      </Card>
      <Card title="Agenda y partners">
        <F name="cal_client_event_slug" label="Cal.com · consulta de clientes" v={x.cal_client_event_slug} ph="tu-usuario/consulta" hint="Solo el final del enlace: cal.com/…" />
        <F name="cal_recruit_event_slug" label="Cal.com · entrevista de reclutamiento" v={x.cal_recruit_event_slug} ph="tu-usuario/entrevista" />
        <F name="pre_licensing_url" label="Curso Pre-Licensing" v={x.pre_licensing_url} ph="https://…" />
        <F name="qa_zoom_url" label="Calendario Q&A / clases (Zoom)" v={x.qa_zoom_url} ph="https://…" />
        <F name="eo_partner_url" label="Partner de E&O" v={x.eo_partner_url} ph="https://…" />
        <F name="ce_partner_url" label="Partner de Continuing Education" v={x.ce_partner_url} ph="https://…" />
        <div className="sm:col-span-2"><label htmlFor="class_schedule" className={lab}>Horario de clases en vivo y Q&A (una línea por clase)</label>
          <textarea id="class_schedule" name="class_schedule" rows={4} defaultValue={x.class_schedule ?? ''} className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100" /></div>
      </Card>
      <Card title="Inversión publicitaria mensual (USD)" sub="Se usa para calcular CPL y CPA en el Command Center.">
        <F name="ad_spend_clients" label="Clientes" v={x.ad_spend_clients} type="number" step="0.01" />
        <F name="ad_spend_recruit" label="Reclutamiento" v={x.ad_spend_recruit} type="number" step="0.01" />
      </Card>
      <button className="h-11 rounded-lg border border-emerald-500 bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700">Guardar configuración</button>
    </form>
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
      <h2 className="text-sm font-semibold">Calificación de leads (scoring)</h2>
      <p className="mb-3 mt-1 text-xs text-slate-400">Puntaje de 0 a 100 con estas reglas. Premium y Estándar se definen por los umbrales; el resto es Básico. El correo se valida gratis comprobando que su dominio reciba mensajes.</p>
      <form action={saveScoring} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-300">Puntos base<input name="base" type="number" step="1" defaultValue={rules.base} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: menos de $100<input name="b_lt100" type="number" step="1" defaultValue={rules.budget['lt100']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: $100 a $250<input name="b_100_250" type="number" step="1" defaultValue={rules.budget['100_250']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: $250 a $500<input name="b_250_500" type="number" step="1" defaultValue={rules.budget['250_500']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: $500 a $1,000<input name="b_500_1000" type="number" step="1" defaultValue={rules.budget['500_1000']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: más de $1,000<input name="b_gt1000" type="number" step="1" defaultValue={rules.budget['gt1000']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Presupuesto: aún no lo sabe<input name="b_unsure" type="number" step="1" defaultValue={rules.budget['unsure']} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Teléfono válido<input name="phone_valid" type="number" step="1" defaultValue={rules.phone_valid} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Autorizó llamada o Zoom<input name="call_consent" type="number" step="1" defaultValue={rules.call_consent} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Correo de calidad<input name="email_good" type="number" step="1" defaultValue={rules.email_good} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Correo desechable (resta)<input name="email_disposable" type="number" step="1" defaultValue={rules.email_disposable} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Dominio sin servidor de correo (resta)<input name="email_no_mx" type="number" step="1" defaultValue={rules.email_no_mx} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Posible error al escribir el correo (resta)<input name="email_typo" type="number" step="1" defaultValue={rules.email_typo} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Correo genérico info@, admin@ (resta)<input name="email_role" type="number" step="1" defaultValue={rules.email_role} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Teléfono inválido (resta)<input name="phone_invalid" type="number" step="1" defaultValue={rules.phone_invalid} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Nombre sospechoso (resta)<input name="name_suspicious" type="number" step="1" defaultValue={rules.name_suspicious} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Edad ideal desde<input name="age_min" type="number" step="1" defaultValue={rules.age_bonus.min} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Edad ideal hasta<input name="age_max" type="number" step="1" defaultValue={rules.age_bonus.max} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Puntos por edad ideal<input name="age_points" type="number" step="1" defaultValue={rules.age_bonus.points} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Puntaje mínimo Premium<input name="thr_premium" type="number" step="1" defaultValue={rules.thresholds.premium} className={`${field} mt-1.5`} /></label>
          <label className="text-xs text-slate-300">Puntaje mínimo Estándar<input name="thr_standard" type="number" step="1" defaultValue={rules.thresholds.standard} className={`${field} mt-1.5`} /></label>
        </div>
        <button className="h-10 rounded-lg border border-emerald-500 bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700">Guardar reglas</button>
      </form>
      <form action={rescoreAll} className="mt-3 border-t border-slate-800 pt-3">
        <button className="h-10 rounded-lg border border-slate-600 px-4 text-sm text-slate-100 hover:bg-slate-800">Recalcular puntajes de los leads existentes</button>
      </form>
    </section>
    </div>
  );
}
