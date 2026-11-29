export default function Agreement({ s }: { s: any }) {
  const tiers: { level: number; requirement: string }[] = Array.isArray(s?.commission_tiers) ? s.commission_tiers : [];
  const initial = Number(s?.default_agent_comp_level ?? 75);
  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-slate-300">
      <p className="font-semibold text-slate-100">ACUERDO DE CONTRATISTA INDEPENDIENTE (1099) · {s?.contract_version}</p>
      <p>Entre {s?.llc_name} («la Agencia») y el firmante («el Contratista»).</p>
      <p><b className="text-slate-100">1. Relación 1099.</b> El Contratista es contratista independiente y no empleado: controla su tiempo y sus métodos, paga sus impuestos y gastos, y no recibe salario ni beneficios laborales. Debe mantener licencia estatal vigente y cobertura E&amp;O.</p>
      <p><b className="text-slate-100">2. Comisiones y ascensos.</b> Se pagan según la tabla siguiente, sobre la prima efectivamente cobrada por la aseguradora, y están sujetas a chargebacks por lapso o cancelación. Nivel inicial: {initial}%.</p>
      <table className="w-full text-xs">
        <tbody>
          <tr className="border-t border-slate-700"><td className="py-1.5">Inicio</td><td className="font-mono text-emerald-300">{initial}%</td></tr>
          {tiers.map((t, i) => <tr key={i} className="border-t border-slate-700"><td className="py-1.5 pr-3">{t.requirement}</td><td className="font-mono text-emerald-300">{t.level}%</td></tr>)}
        </tbody>
      </table>
      <p><b className="text-slate-100">3. Confidencialidad.</b> Los leads, los datos de clientes, los guiones y la tecnología de la Agencia son confidenciales y solo se usan para el negocio de la Agencia, conforme a la ley. No se capturan SSN, tarjetas ni datos médicos fuera de la e-App oficial de la aseguradora.</p>
      <p><b className="text-slate-100">4. No-solicitación.</b> Durante la relación y 12 meses después, no solicitará agentes, candidatos ni leads de la Agencia para otra organización (su exigibilidad varía por estado).</p>
      <p><b className="text-slate-100">5. Cumplimiento.</b> Cumplirá las leyes de seguros, TCPA y CAN-SPAM y usará solo materiales aprobados. El IUL es un contrato de seguro de vida con acumulación indexada y beneficios en vida: no puede presentarse como inversión, cuenta bancaria ni libre de riesgo.</p>
      <p><b className="text-slate-100">6. Terminación.</b> Cualquiera de las partes puede terminar la relación con aviso por escrito.</p>
      <p className="text-xs italic text-slate-400">Plantilla: debe ser revisada por tu asesor legal antes de usarse.</p>
    </div>
  );
}
