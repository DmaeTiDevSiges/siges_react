-- Desfaz a trava da 20261318. A correção da visita 3327 é mantida de propósito.
BEGIN;
DROP TRIGGER IF EXISTS trg_guard_orders_visits_report ON public.orders_visits;
DROP FUNCTION IF EXISTS public.fn_guard_orders_visits_report();
COMMIT;
