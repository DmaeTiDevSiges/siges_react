-- Reverte a 20261305. Apaga também as permissões já concedidas para a Central.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_central_orders_overdue(integer, integer);
DROP FUNCTION IF EXISTS public.fn_central_assets_unavailable(integer);
DELETE FROM public.cfg_routes WHERE route_key = 'dashboard_central';
COMMIT;

NOTIFY pgrst, 'reload schema';
