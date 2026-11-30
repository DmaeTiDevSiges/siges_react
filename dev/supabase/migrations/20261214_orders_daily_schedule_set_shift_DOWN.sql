-- Reverte 20261214_orders_daily_schedule_set_shift.sql.
-- Remove só a função: os turnos já alterados permanecem no calendário.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_orders_daily_schedule_set_shift(BIGINT, DATE, TEXT, BOOLEAN);
COMMIT;
NOTIFY pgrst, 'reload schema';
