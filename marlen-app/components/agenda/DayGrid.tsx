'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { apptBlockLook, catStyle, avatarColor } from '@/lib/categories';
import { citaCambiada, fmt, minutesOfDay, nowMinutes, dayKey, DAY_START, DAY_END, durLbl } from '@/lib/time';
import { syncAppointmentReminderAction } from '@/app/actions/reminder-sync';
import { moveAppointment } from '@/lib/move-appointment';
import { createClient } from '@/lib/supabase/client';
import type { AgendaAppt, AgendaBlock, Provider } from '@/lib/types';
import { useDragAppointment, COL_W } from '@/hooks/useDragAppointment';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { shallowSet } from '@/hooks/useShallowQuery';
import { useToast } from '@/components/Toast';
import { usePlace } from '@/components/agenda/PlaceContext';
import { useAppShellMode } from '@/hooks/useAppShellMode';
import { providerShortLabel } from '@/lib/team';
import { freeStarts, nearestStart, type BusyRange } from '@/lib/place-slots';
import {
  agendaOverlay,
  dropSettledPending,
  mergeAgendaAppointments,
  subscribeAgendaOverlay,
} from '@/lib/pending-appts';
import { GripVertical } from 'lucide-react';

const PLACE_ID = '__place__';
const SLOT_STEP = 15;
const FINE_POINTER_MQ = '(hover: hover) and (pointer: fine)';

function armColor(p: number) {
  if (p >= 0.72) return '#22C55E';
  if (p >= 0.38) return '#F59E0B';
  return '#E11D48';
}
const HOUR_W = 46;
const COL_INSET = 4;

function subscribeFinePointer(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(FINE_POINTER_MQ);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

function readFinePointer() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(FINE_POINTER_MQ).matches;
}

function busyForProvider(
  providerId: string,
  appointments: AgendaAppt[],
  blocks: AgendaBlock[],
  optimistic: Record<string, { start: number; provider: string }>,
  excludeId?: string | null,
): BusyRange[] {
  const ranges: BusyRange[] = [];
  for (const a of appointments) {
    if (excludeId && a.id === excludeId) continue;
    const o = optimistic[a.id];
    const provider = o?.provider ?? a.provider_id;
    if (provider !== providerId) continue;
    const start = o?.start ?? minutesOfDay(a.starts_at);
    ranges.push({ start, end: start + a.duration_min });
  }
  for (const b of blocks) {
    if (b.provider_id !== providerId) continue;
    const start = minutesOfDay(b.starts_at);
    ranges.push({ start, end: start + b.duration_min });
  }
  return ranges;
}

export default function DayGrid({
  date, providers, appointments, blocks, canMoveProvider, selectedPro,
}: {
  date: string;
  providers: Provider[];
  appointments: AgendaAppt[];
  blocks: AgendaBlock[];
  canMoveProvider: boolean;
  selectedPro?: string | null;
}) {
  const HOUR_H = 96;
  const pxPerMin = HOUR_H / 60;
  const gridH = (DAY_END - DAY_START) * pxPerMin;
  const [optimistic, setOptimistic] = useState<Record<string, { start: number; provider: string }>>({});
  const [now, setNow] = useState(nowMinutes);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [colW, setColW] = useState(COL_W);
  const toast = useToast();
  const wide = useAppShellMode() === 'wide';
  const finePointer = useSyncExternalStore(subscribeFinePointer, readFinePointer, () => false);
  const showSlotHover = wide && finePointer;
  const { placing, durationMin, starts, pick, clientLabel, serviceName, onPick, excludeId } = usePlace();
  const overlay = useSyncExternalStore(subscribeAgendaOverlay, agendaOverlay, agendaOverlay);
  const shown = useMemo(
    () => mergeAgendaAppointments(appointments, date),
    [appointments, overlay, date],
  );
  useRealtimeRefresh(['appointments', 'time_blocks']);
  useEffect(() => {
    const t = setInterval(() => setNow(nowMinutes()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    dropSettledPending(appointments);
  }, [appointments]);
  useEffect(() => {
    setOptimistic(prev => {
      let changed = false;
      const next = { ...prev };
      for (const a of appointments) {
        const o = next[a.id];
        if (!o) continue;
        if (o.start === minutesOfDay(a.starts_at) && o.provider === a.provider_id) {
          delete next[a.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [appointments]);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const sync = () => {
      const available = el.clientWidth - HOUR_W - 4;
      const per = Math.floor(available / Math.max(providers.length, 1));
      setColW(Math.max(COL_W, per));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [providers.length]);

  useEffect(() => {
    if (!selectedPro || !scrollRef.current) return;
    const i = providers.findIndex(p => p.id === selectedPro);
    if (i <= 0) return;
    scrollRef.current.scrollLeft = i * colW;
  }, [selectedPro, providers, colW]);

  const openAppt = useCallback((id: string) => {
    shallowSet({ appt: id });
  }, []);

  const { drag, arm, onHandleDown, onCardDown, onCardClick } = useDragAppointment({
    pxPerMin,
    snap: 15,
    providerIds: canMoveProvider ? providers.map(p => p.id) : [providers[0]?.id],
    scrollRef,
    gridRef,
    colW,
    immediate: finePointer,
    snapStart: (start, providerId, id) => {
      if (id !== PLACE_ID) return start;
      return nearestStart(start, starts[providerId] ?? []);
    },
    onDrop: (id, start, providerId) => {
      if (id === PLACE_ID) {
        onPick({ providerId, startMin: start });
        return;
      }
      const who = providerShortLabel(providers.find(p => p.id === providerId)?.full_name ?? '') || null;
      const from = shown.find(a => a.id === id);
      const prevStart = optimistic[id]?.start ?? (from ? minutesOfDay(from.starts_at) : start);
      const prevProvider = optimistic[id]?.provider ?? from?.provider_id ?? providerId;
      const providerChanged = prevProvider !== providerId;
      setOptimistic(o => ({ ...o, [id]: { start, provider: providerId } }));
      void (async () => {
        const r = await moveAppointment(createClient(), { id, date, startMin: start, providerId });
        if (r.ok) void syncAppointmentReminderAction(id);
        if (r.ok) {
          toast(citaCambiada(start, providerChanged ? who : null), {
            undo: () => {
              setOptimistic(o => ({ ...o, [id]: { start: prevStart, provider: prevProvider } }));
              void moveAppointment(createClient(), {
                id, date, startMin: prevStart, providerId: prevProvider,
              }).then(back => {
                if (back.ok) return;
                setOptimistic(o => ({ ...o, [id]: { start, provider: providerId } }));
                toast(back.error ?? 'No se ha podido deshacer', 'err');
              });
            },
          });
          return;
        }
        setOptimistic(o => {
          const next = { ...o };
          delete next[id];
          return next;
        });
        toast(r.error ?? 'No se ha podido mover la cita', 'err');
      })();
    },
  });

  const hours: { label: string; top: number }[] = [];
  const quarters: number[] = [];
  for (let m = DAY_START; m <= DAY_END; m += 15) {
    if (m % 60 === 0) hours.push({ label: fmt(m), top: (m - DAY_START) * pxPerMin });
    else quarters.push((m - DAY_START) * pxPerMin);
  }

  const place = (a: AgendaAppt) => {
    const o = optimistic[a.id];
    const live = drag?.id === a.id ? drag : null;
    return {
      start: live?.start ?? o?.start ?? minutesOfDay(a.starts_at),
      provider: live?.providerId ?? o?.provider ?? a.provider_id,
      dragging: !!live,
    };
  };

  const solo = providers.length <= 1;
  const dropCol = drag ? Math.max(0, providers.findIndex(p => p.id === drag.providerId)) : -1;
  const cardW = solo ? `calc(100% - ${COL_INSET}px)` : colW - COL_INSET;
  const slotH = SLOT_STEP * pxPerMin - 2;

  const tapSlot = (providerId: string, startMin: number) => {
    if (placing) {
      if (durationMin) {
        const allowed = starts[providerId];
        const list = allowed?.length
          ? allowed
          : freeStarts(
            busyForProvider(providerId, shown, blocks, optimistic, excludeId),
            { dayStart: DAY_START, dayEnd: DAY_END, durationMin, step: SLOT_STEP },
          );
        if (!list.includes(startMin)) {
          toast(`Aquí no caben ${durationMin} min`, 'err');
          return;
        }
      }
      onPick({ providerId, startMin });
      return;
    }
    const hora = `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`;
    shallowSet({
      new: '1',
      con: providerId,
      hora,
      appt: null,
      wait: null,
      block: null,
      bloqueo: null,
    });
  };

  const openEmpty = (providerId: string, clientY: number, el: HTMLElement) => {
    if (drag || placing) return;
    const y = clientY - el.getBoundingClientRect().top;
    const snapped = Math.round((DAY_START + y / pxPerMin) / SLOT_STEP) * SLOT_STEP;
    const start = Math.max(DAY_START, Math.min(DAY_END - SLOT_STEP, snapped));
    tapSlot(providerId, start);
  };

  const slotsByProvider = useMemo(() => {
    const map: Record<string, number[]> = {};
    for (const p of providers) {
      if (placing && durationMin && starts[p.id]?.length) {
        map[p.id] = starts[p.id];
        continue;
      }
      const busy = busyForProvider(p.id, shown, blocks, optimistic, excludeId);
      map[p.id] = freeStarts(busy, {
        dayStart: DAY_START,
        dayEnd: DAY_END,
        durationMin: placing && durationMin ? durationMin : undefined,
        step: SLOT_STEP,
      });
    }
    return map;
  }, [providers, shown, blocks, optimistic, excludeId, placing, durationMin, starts]);

  return (
    <div className="flex h-0 min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        className={`min-h-0 flex-1 overflow-auto ${placing ? 'pb-4' : 'pb-16'} select-none [-webkit-touch-callout:none] ${drag ? 'touch-none overscroll-none' : ''}`}
        onContextMenu={e => e.preventDefault()}
      >
        <div className={solo ? 'w-full pr-1' : 'min-w-max pr-1'}>
          <div className="sticky top-0 z-[6] flex bg-[linear-gradient(180deg,rgb(var(--c-soft))_74%,rgb(var(--c-soft)/0))] pb-1.5 pt-0.5">
            <div className="sticky left-0 z-[7] shrink-0 bg-surface-soft" style={{ width: HOUR_W }} />
            {providers.map(p => {
              const count = shown.filter(a => place(a).provider === p.id).length;
              return (
                <div
                  key={p.id}
                  className={solo ? 'min-w-0 flex-1' : 'shrink-0'}
                  style={solo ? undefined : { width: colW }}
                >
                  <div
                    className="flex items-center gap-2 border-b-2 px-1 pb-2.5"
                    style={{ borderColor: p.color ?? avatarColor(p.full_name) }}
                  >
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
                      style={{ background: p.color ?? avatarColor(p.full_name) }}
                    >
                      {p.initials}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{providerShortLabel(p.full_name)}</span>
                      <span className="block text-[12px] text-ink-3">{count ? `${count} ${count === 1 ? 'cita' : 'citas'}` : 'libre'}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex">
            <div className="sticky left-0 z-[5] shrink-0 bg-surface-soft" style={{ width: HOUR_W, height: gridH }}>
              {hours.map(h => (
                <div key={h.label} className="absolute right-2 -translate-y-1.5 text-micro font-semibold tabular-nums text-ink-3" style={{ top: h.top }}>
                  {h.label}
                </div>
              ))}
            </div>

            <div
              ref={gridRef}
              className={solo ? 'relative min-w-0 flex-1' : 'relative'}
              style={{ height: gridH, width: solo ? undefined : providers.length * colW }}
            >
              {quarters.map(top => (
                <div key={`q-${top}`} className="absolute inset-x-0 h-px bg-grid-soft" style={{ top }} />
              ))}
              {hours.map(h => (
                <div key={h.label} className="absolute inset-x-0 h-[1.5px] bg-grid-h" style={{ top: h.top }} />
              ))}
              {providers.slice(1).map((_, i) => (
                <div key={i} className="absolute top-0 w-px bg-grid-v" style={{ left: (i + 1) * colW - 4, height: gridH }} />
              ))}
              {shown.length === 0 && (
                <p className="absolute inset-x-4 z-[2] text-center text-body font-semibold text-ink-2" style={{ top: 48 }}>
                  No hay citas este día
                </p>
              )}

              {dropCol >= 0 && (
                <div
                  className="pointer-events-none absolute top-0 z-[3] bg-v-soft/90"
                  style={{ left: solo ? 0 : dropCol * colW, width: solo ? '100%' : colW, height: gridH }}
                />
              )}

              {drag && (
                <div
                  className="pointer-events-none absolute z-[9] flex items-center"
                  style={{ top: (drag.start - DAY_START) * pxPerMin, width: solo ? '100%' : providers.length * colW }}
                >
                  <span className="-ml-1 rounded-badge bg-v px-1.5 py-0.5 text-caption font-extrabold tabular-nums text-white">
                    {fmt(drag.start)}
                  </span>
                  <span className="h-0.5 flex-1 bg-v" />
                </div>
              )}

              {dayKey(date) === dayKey(new Date()) && now >= DAY_START && now <= DAY_END && (
                <div
                  className="pointer-events-none absolute z-[8] flex items-center"
                  style={{ top: (now - DAY_START) * pxPerMin, width: solo ? '100%' : providers.length * colW }}
                >
                  <span className="-ml-1 grid h-5 shrink-0 place-items-center rounded-pill bg-ink px-1.5 text-[11px] font-bold tabular-nums text-white">
                    {fmt(now)}
                  </span>
                  <span className="h-0.5 flex-1 bg-ink" />
                </div>
              )}

              <div className={`relative z-[1] flex ${solo ? 'h-full w-full' : ''}`}>
                {providers.map(p => (
                  <div
                    key={p.id}
                    className={solo ? 'relative min-w-0 flex-1' : 'relative shrink-0'}
                    style={{ width: solo ? undefined : colW, height: gridH }}
                    onClick={e => {
                      if (e.target !== e.currentTarget) return;
                      openEmpty(p.id, e.clientY, e.currentTarget);
                    }}
                  >
                    {((showSlotHover || placing) ? (slotsByProvider[p.id] ?? []) : []).map(t => {
                      const selected = !!pick
                        && pick.providerId === p.id
                        && pick.startMin === t;
                      const showPlus = placing && !!durationMin;
                      return (
                        <button
                          key={`${p.id}-${t}`}
                          type="button"
                          aria-label={`Hueco ${fmt(t)}${durationMin ? ` · ${durLbl(durationMin)}` : ''} con ${providerShortLabel(p.full_name)}`}
                          aria-pressed={selected}
                          onClick={e => {
                            e.stopPropagation();
                            tapSlot(p.id, t);
                          }}
                          className={`group absolute left-0.5 right-1 z-[3] flex items-center justify-center rounded-[9px] border-0 transition-colors ${
                            selected
                              ? 'bg-[rgba(208,0,168,.14)] ring-1 ring-[rgba(208,0,168,.5)]'
                              : showPlus
                                ? 'bg-[rgba(208,0,168,.06)] hover:bg-[rgba(208,0,168,.12)]'
                                : 'bg-transparent hover:bg-[rgba(208,0,168,.08)]'
                          }`}
                          style={{
                            top: (t - DAY_START) * pxPerMin + 1,
                            height: slotH,
                          }}
                        >
                          {showPlus && (
                            <span className="bg-grad bg-clip-text text-[14px] font-bold leading-none text-transparent">
                              +
                            </span>
                          )}
                          <span
                            className={`pointer-events-none absolute left-1.5 top-0.5 text-[10.5px] font-bold tabular-nums text-ink transition-opacity ${
                              selected
                                ? 'opacity-90'
                                : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            {fmt(t)}
                          </span>
                        </button>
                      );
                    })}
                    {blocks.filter(b => b.provider_id === p.id).map(b => {
                      const start = minutesOfDay(b.starts_at);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            if (placing) return;
                            shallowSet({ bloqueo: b.id });
                          }}
                          className="absolute left-0.5 right-1 flex items-center justify-center rounded-icon border border-dashed border-handle bg-block text-caption font-bold text-ink-3"
                          style={{ top: (start - DAY_START) * pxPerMin + 2, height: b.duration_min * pxPerMin - 6 }}
                        >
                          {b.label ?? b.reason}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {shown.map(a => {
                const pos = place(a);
                const col = providers.findIndex(p => p.id === pos.provider);
                if (col < 0) return null;
                const cat = catStyle(a.category, { color: a.service_color });
                const look = apptBlockLook(cat.color, a.status === 'done');
                const canDrag = a.status !== 'done';
                return (
                  <div
                    key={a.id}
                    data-id={a.id}
                    data-no-pull
                    className={`absolute flex overflow-hidden rounded-[12px] shadow-sm select-none [-webkit-touch-callout:none] ${pos.dragging ? 'touch-none' : ''}`}
                    style={{
                      left: solo ? 0 : col * colW,
                      width: cardW,
                      top: (pos.start - DAY_START) * pxPerMin + 1,
                      height: a.duration_min * pxPerMin - 3,
                      background: look.background,
                      boxShadow: pos.dragging ? 'var(--sh-drag)' : undefined,
                      transform: pos.dragging ? 'scale(1.03)' : 'none',
                      opacity: placing ? 0.55 : (a.status === 'done' ? 0.72 : 1),
                      zIndex: pos.dragging ? 12 : 2,
                      pointerEvents: placing ? 'none' : undefined,
                    }}
                    onPointerDown={!placing && canDrag ? e => onCardDown(e, a.id, pos.start, pos.provider, a.duration_min) : undefined}
                    onContextMenu={e => e.preventDefault()}
                  >
                    {arm?.id === a.id && (
                      <span className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-1 bg-black/10">
                        <span className="block h-full" style={{ width: `${Math.round(arm.p * 100)}%`, background: armColor(arm.p) }} />
                      </span>
                    )}
                    {canDrag && (
                      <button
                        type="button"
                        data-drag-handle
                        aria-label={`Mover cita de ${a.client_label}`}
                        className="relative flex w-7 shrink-0 select-none cursor-grab items-center justify-center before:absolute before:-inset-y-2 before:-left-2.5 before:-right-1.5 before:content-[''] [-webkit-touch-callout:none] active:cursor-grabbing"
                        style={{ color: look.handleColor }}
                        draggable={false}
                        onPointerDown={e => onHandleDown(e, a.id, pos.start, pos.provider, a.duration_min)}
                        onClick={e => e.stopPropagation()}
                        onContextMenu={e => e.preventDefault()}
                      >
                        <GripVertical size={15} strokeWidth={2.2} />
                      </button>
                    )}
                    <button
                      type="button"
                      tabIndex={0}
                      aria-label={`${a.client_label}, ${a.service_name}, ${fmt(pos.start)}`}
                      onClick={e => { if (!onCardClick(e)) openAppt(a.id); }}
                      className="min-w-0 flex-1 overflow-hidden px-1.5 py-1.5 text-left"
                    >
                      <div className="flex items-center gap-[5px]">
                        <span
                          className="truncate text-label font-bold leading-tight tracking-[-.01em]"
                          style={{ color: look.nameColor }}
                        >
                          {a.client_label}
                        </span>
                      </div>
                      <div className="truncate text-caption font-medium" style={{ color: look.metaColor }}>
                        {a.service_name}
                      </div>
                      {a.note && (
                        <div className="truncate text-micro font-medium" style={{ color: look.metaColor }}>
                          {a.note}
                        </div>
                      )}
                      <div className="mt-0.5 text-micro font-semibold tabular-nums" style={{ color: look.timeColor }}>
                        {fmt(pos.start)} – {fmt(pos.start + a.duration_min)}
                      </div>
                    </button>
                  </div>
                );
              })}
              {placing && (drag?.id === PLACE_ID || pick) && durationMin && (() => {
                const live = drag?.id === PLACE_ID
                  ? { providerId: drag.providerId, startMin: drag.start }
                  : pick;
                if (!live) return null;
                const col = providers.findIndex(p => p.id === live.providerId);
                if (col < 0) return null;
                const who = providerShortLabel(providers[col]?.full_name ?? '');
                const dragging = drag?.id === PLACE_ID;
                return (
                  <div
                    data-no-pull
                    className={`absolute z-[10] flex overflow-hidden rounded-pill bg-grad text-white shadow-drag ring-2 ring-white/90 select-none [-webkit-touch-callout:none] ${dragging ? 'touch-none' : ''}`}
                    style={{
                      left: solo ? 0 : col * colW,
                      width: cardW,
                      top: (live.startMin - DAY_START) * pxPerMin + 2,
                      height: durationMin * pxPerMin - 6,
                      transform: dragging ? 'scale(1.03)' : 'none',
                    }}
                    onPointerDown={e => onCardDown(e, PLACE_ID, live.startMin, live.providerId, durationMin)}
                    onContextMenu={e => e.preventDefault()}
                  >
                    {arm?.id === PLACE_ID && (
                      <span className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-1 bg-white/25">
                        <span className="block h-full" style={{ width: `${Math.round(arm.p * 100)}%`, background: armColor(arm.p) }} />
                      </span>
                    )}
                    <button
                      type="button"
                      data-drag-handle
                      aria-label="Mover la hora de la cita"
                      className="relative flex w-7 shrink-0 select-none cursor-grab items-center justify-center text-white/80 before:absolute before:-inset-y-2 before:-left-2.5 before:-right-1.5 before:content-[''] [-webkit-touch-callout:none] active:cursor-grabbing"
                      draggable={false}
                      onPointerDown={e => onHandleDown(e, PLACE_ID, live.startMin, live.providerId, durationMin)}
                      onClick={e => e.stopPropagation()}
                      onContextMenu={e => e.preventDefault()}
                    >
                      <GripVertical size={15} strokeWidth={2.2} />
                    </button>
                    <div className="min-w-0 flex-1 overflow-hidden px-1.5 py-1.5">
                      <p className="text-micro font-extrabold uppercase tracking-[.06em] text-white/85">Nueva</p>
                      <p className="text-label font-extrabold tabular-nums">
                        {fmt(live.startMin)} → {fmt(live.startMin + durationMin)}
                      </p>
                      <p className="overflow-x-auto whitespace-nowrap text-micro font-semibold text-white/90 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {[clientLabel, serviceName || who].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {placing && (
        <div className="shrink-0 px-5 pb-2.5 pt-2 text-center text-caption font-semibold text-ink-2">
          {durationMin
            ? (pick ? 'Arrastra la cita o toca otro hueco' : 'Toca un hueco del día o Elegir hora')
            : 'Elige clienta/e y el servicio. El día se queda a la vista.'}
        </div>
      )}
    </div>
  );
}
