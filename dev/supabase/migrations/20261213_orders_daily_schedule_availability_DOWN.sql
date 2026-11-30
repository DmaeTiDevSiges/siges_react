-- Reverte 20261213_orders_daily_schedule_availability.sql (só remove a consulta; não há dados).
BEGIN;
DROP FUNCTION IF EXISTS public.fn_orders_daily_schedule_availability(BIGINT, DATE);
COMMIT;
NOTIFY pgrst, 'reload schema';
