-- Índice para las citas del día y «Por volver»: salón, estado y fecha.
-- No cambia filas. La consulta sigue siendo la misma; Postgres puede saltarse
-- estados que no tocan.

create index if not exists appointments_salon_status_starts_idx
  on appointments (salon_id, status, starts_at);
