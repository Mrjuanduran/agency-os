import { SCORE_LABEL, SCORE_TONE } from '@/lib/crm';

export default function ScoreBadge({ label, score }: { label?: string | null; score?: number | null }) {
  if (!label) return null;
  return <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${SCORE_TONE[label] ?? ''}`}>{SCORE_LABEL[label] ?? label}{score != null ? ` · ${score}` : ''}</span>;
}
