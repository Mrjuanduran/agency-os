/** Cifras principales en una sola franja: regla dorada arriba y divisiones finas. */
export default function Ledger({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px border-t-[3px] border-gold bg-slate-800 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="min-w-0 bg-slate-900 p-4">
          <dt className="text-xs text-slate-300">{i.label}</dt>
          <dd className="mt-2 break-words font-display text-2xl font-black tabular-nums tracking-tight sm:text-3xl">{i.value}</dd>
          {i.note && <dd className="mt-1 text-xs leading-snug text-slate-400">{i.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
