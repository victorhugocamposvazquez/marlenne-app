import Skeleton from '@/components/ui/Skeleton';

export default function LeadsLoading() {
  return (
    <div className="flex h-0 min-h-0 flex-1 flex-col px-6 pt-5" aria-busy="true" aria-label="Cargando leads">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="mt-2 h-4 w-20" />
      <Skeleton className="mt-4 h-11 rounded-pill" />
      <Skeleton className="mt-3 h-[54px] rounded-field" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="mt-3 flex items-center gap-3">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="mt-2 h-3 w-48" />
          </div>
        </div>
      ))}
    </div>
  );
}
