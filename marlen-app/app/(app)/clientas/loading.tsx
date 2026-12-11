import Skeleton from '@/components/ui/Skeleton';

export default function ClientasLoading() {
  return (
    <div className="flex h-0 min-h-0 flex-1 flex-col px-6 pt-5" aria-busy="true" aria-label="Cargando clientas">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="mt-2 h-4 w-24" />
      <Skeleton className="mt-4 h-[54px] rounded-field" />
      <div className="mt-3 flex gap-2">
        <Skeleton className="h-8 w-16 rounded-pill" />
        <Skeleton className="h-8 w-20 rounded-pill" />
        <Skeleton className="h-8 w-16 rounded-pill" />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="mt-3 flex items-center gap-3">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-2 h-3 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
