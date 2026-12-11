'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Home, Calendar, Users, Settings, Plus, MoreVertical } from 'lucide-react';
import { usePrefetchOk } from '@/hooks/net-client';
import { shallowSet, useShallowParam } from '@/hooks/useShallowQuery';

const PRIMARY = new Set(['/hoy', '/agenda', '/clientas']);

export default function BottomNav({
  role,
  account,
}: {
  role: string;
  account?: ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const prefetchOk = usePrefetchOk();
  const creating = useShallowParam('new');
  const editing = useShallowParam('appt');
  const addingMember = useShallowParam('miembro');
  const task = useShallowParam('tarea');
  const perfil = useShallowParam('perfil');
  const mas = useShallowParam('mas');
  const on = (p: string) => path.startsWith(p);
  // Marketing necesita toda la altura: el menú tapa acciones de imagen/texto.
  if (path.startsWith('/ajustes/marketing')) return null;
  if (creating === '1' || editing || addingMember === '1' || task || perfil === '1' || mas === '1') return null;

  const moreActive = on('/tareas') || mas === '1';

  const Item = ({ href, icon: Icon, label }: { href: string; icon: typeof Home; label: string }) => {
    const active = on(href);
    const warm = PRIMARY.has(href);
    return (
      <Link
        href={href}
        prefetch={warm || prefetchOk ? undefined : false}
        onPointerDown={() => {
          if (warm) router.prefetch(href);
        }}
        className="flex min-h-[44px] flex-col items-center justify-center gap-px no-underline"
        style={{ color: active ? 'rgb(var(--c-ink))' : 'rgb(var(--c-ink-3))' }}
      >
        <span className="grid h-7 w-7 place-items-center">
          <Icon size={26} strokeWidth={active ? 2.2 : 1.8} />
        </span>
        <span className={`text-[11px] ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
      </Link>
    );
  };

  const showClientas = role !== 'provider';
  const cols = showClientas ? 6 : 5;

  const create = () => {
    if (on('/tareas')) {
      shallowSet({ tarea: '1', tscope: 'centro' });
      return;
    }
    if (on('/clientas')) {
      shallowSet({
        alta: '1',
        new: null, con: null, hora: null, nombre: null, servicio: null, client: null,
        wait: null, block: null, bloqueo: null, appt: null, close: null, miembro: null,
      });
      return;
    }
    shallowSet({
      new: '1',
      con: null, hora: null, nombre: null, servicio: null, client: null,
      wait: null, block: null, bloqueo: null, appt: null, close: null, alta: null, miembro: null,
    });
  };

  const showFab = on('/agenda') || on('/clientas') || on('/tareas');
  const fabLabel = on('/tareas')
    ? 'Nueva tarea'
    : on('/clientas')
      ? 'Nueva clienta'
      : 'Nueva cita';

  return (
    <nav className="app-bottom-nav relative z-40 shrink-0 border-t border-surface-line bg-white px-0.5 pt-3 pb-[max(2px,env(safe-area-inset-bottom))] standalone:pb-[max(4px,calc(env(safe-area-inset-bottom)-12px))]">
      {showFab && (
        <button
          type="button"
          aria-label={fabLabel}
          onClick={create}
          className="absolute bottom-[calc(100%+10px)] right-4 grid h-14 w-14 place-items-center rounded-full bg-grad text-white shadow-[0_10px_24px_rgba(200,30,143,0.45)] motion-safe:active:scale-[.96]"
        >
          <Plus size={26} strokeWidth={2.4} />
        </button>
      )}
      <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        <Item href="/hoy" icon={Home} label="Hoy" />
        <Item href="/agenda" icon={Calendar} label="Agenda" />
        {showClientas && <Item href="/clientas" icon={Users} label="Clientas" />}
        <button
          type="button"
          aria-label="Más"
          aria-expanded={mas === '1'}
          onClick={() => shallowSet({ mas: '1' })}
          className="flex min-h-[44px] flex-col items-center justify-center gap-px border-0 bg-transparent p-0"
          style={{ color: moreActive ? 'rgb(var(--c-ink))' : 'rgb(var(--c-ink-3))' }}
        >
          <span className="grid h-7 w-7 place-items-center">
            <MoreVertical size={26} strokeWidth={moreActive ? 2.2 : 1.8} />
          </span>
          <span className={`text-[11px] ${moreActive ? 'font-bold' : 'font-medium'}`}>Más</span>
        </button>
        <Item href="/ajustes" icon={Settings} label="Ajustes" />
        {account}
      </div>
    </nav>
  );
}
