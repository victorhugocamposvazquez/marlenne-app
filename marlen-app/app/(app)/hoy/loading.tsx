import Skeleton from '@/components/ui/Skeleton';

export default function HoyLoading() {
  return (
    <div className="h-0 min-h-0 flex-1 overflow-y-auto px-6 pb-fab pt-5" aria-busy="true" aria-label="Cargando hoy">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-2 h-8 w-44" />
      <Skeleton className="mt-4 h-[132px] rounded-card" />
      <div className="mt-3 flex gap-2.5">
        <Skeleton className="h-24 flex-1 rounded-row" />
        <Skeleton className="h-24 flex-1 rounded-row" />
      </div>
      <Skeleton className="mt-5 h-5 w-24" />
      <Skeleton className="mt-2 h-16 rounded-row" />
      <Skeleton className="mt-2 h-16 rounded-row" />
      <Skeleton className="mt-2 h-16 rounded-row" />
    </div>
  );
}
