-- Reverte a 20261273_orders_budgets_dashboard_route.sql
BEGIN;
DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'orders_budgets_dashboard');
DELETE FROM public.cfg_routes WHERE route_key = 'orders_budgets_dashboard';
COMMIT;
