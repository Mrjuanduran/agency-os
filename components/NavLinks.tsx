'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function NavLinks({ items, badges = {} }: { items: [string, string][]; badges?: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav aria-label="Secciones" className="-mb-px flex gap-1 overflow-x-auto">
      {items.map(([href, label]) => {
        const on = path === href
          || (href === '/agent' ? path.startsWith('/agent/leads') : href !== '/ceo' && path.startsWith(`${href}/`));
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}
            className={`whitespace-nowrap border-b-[3px] px-3 py-2.5 font-display text-sm ${on ? 'border-gold font-extrabold text-slate-100' : 'border-transparent font-semibold text-slate-400 hover:text-slate-100'}`}>
            {label}{badges[href] ? <span className="ml-1.5 bg-red-500/20 px-1.5 text-xs tabular-nums text-red-300">{badges[href]}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
