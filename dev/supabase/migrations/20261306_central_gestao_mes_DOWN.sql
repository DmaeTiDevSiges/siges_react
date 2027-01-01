-- Desfaz a 20261306: os blocos do mês e das semanas passam a mostrar "não carregou".
BEGIN;
DROP FUNCTION IF EXISTS public.fn_central_orders_month();
DROP FUNCTION IF EXISTS public.fn_central_availability_month();
COMMIT;
NOTIFY pgrst, 'reload schema';
