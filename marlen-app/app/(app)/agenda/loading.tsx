import Skeleton from '@/components/ui/Skeleton';

export default function AgendaLoading() {
  return (
    <div className="flex h-0 min-h-0 flex-1 flex-col bg-surface-soft px-4 pt-4" aria-busy="true" aria-label="Cargando agenda">
      <Skeleton className="h-8 w-40" />
      <div className="mt-3 flex gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-12 shrink-0 rounded-row" />
        ))}
      </div>
      <Skeleton className="mt-4 min-h-0 flex-1 rounded-row" />
    </div>
  );
}
