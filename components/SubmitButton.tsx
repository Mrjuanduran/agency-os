'use client';
import { useFormStatus } from 'react-dom';

/** Botón de envío que se bloquea mientras el servidor responde (evita dobles clics). */
export default function SubmitButton({ children, className, pending = 'Un momento…', name, value }: {
  children: React.ReactNode; className?: string; pending?: string; name?: string; value?: string;
}) {
  const s = useFormStatus();
  return <button type="submit" name={name} value={value} disabled={s.pending} aria-busy={s.pending} className={`${className ?? ''} disabled:cursor-wait disabled:opacity-60`}>{s.pending ? pending : children}</button>;
}
