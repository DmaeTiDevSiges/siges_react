-- Reverte a 20261273_dashboard_orders_budgets_route.sql
BEGIN;
DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'dashboard_orders_budgets');
DELETE FROM public.cfg_routes WHERE route_key = 'dashboard_orders_budgets';
COMMIT;
