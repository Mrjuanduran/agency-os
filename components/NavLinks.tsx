'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function NavLinks({ items }: { items: [string, string][] }) {
  const path = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto">
      {items.map(([href, label]) => {
        const on = path === href || (href !== '/ceo' && path.startsWith(href));
        return (
          <Link key={href} href={href}
            className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm ${on ? 'border-emerald-400 text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
