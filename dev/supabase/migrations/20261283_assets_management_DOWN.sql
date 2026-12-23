-- Reverte a 20261283_assets_management.sql
BEGIN;
DROP FUNCTION IF EXISTS public.fn_assets_management_orders(date, date, bigint[], text, text);
DROP FUNCTION IF EXISTS public.fn_assets_management(date, date, bigint[]);
DROP FUNCTION IF EXISTS public.fn_assets_management_base(date, date, bigint[]);
DROP FUNCTION IF EXISTS public.fn_assets_management_scope(bigint[]);
DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'dashboard_assets');
DELETE FROM public.cfg_routes WHERE route_key = 'dashboard_assets';
ALTER TABLE public.cfg_orders_causes_reasons DROP COLUMN IF EXISTS failure_kind;
ALTER TABLE public.cfg_assets_types DROP COLUMN IF EXISTS is_equipment;
COMMIT;
