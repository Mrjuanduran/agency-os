export default function Brand({ className = 'text-xl' }: { className?: string }) {
  return (
    <span className={`font-display font-black italic leading-none tracking-tight ${className}`}>
      DURAN <span className="text-accent">CAPITAL</span>
    </span>
  );
}
