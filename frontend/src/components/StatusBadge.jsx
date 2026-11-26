export default function StatusBadge({ status, label }) {
  const normalized = (status || '').toLowerCase();

  const styles =
    normalized === 'ok' || normalized === 'connected'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : normalized === 'degraded' || normalized === 'loading' || normalized === 'connecting'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-rose-50 text-rose-700 border-rose-200';

  const dotColor =
    normalized === 'ok' || normalized === 'connected'
      ? 'bg-emerald-500'
      : normalized === 'degraded' || normalized === 'loading' || normalized === 'connecting'
        ? 'bg-amber-500'
        : 'bg-rose-500';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {label || status || 'unknown'}
    </span>
  );
}
