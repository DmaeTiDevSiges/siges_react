-- Reverte 20261238_guard_vehicle_single_line_per_visit.sql
BEGIN;
DROP TRIGGER IF EXISTS trg_orders_visits_vehicles_single_line_guard ON public.orders_visits_vehicles;
DROP FUNCTION IF EXISTS public.fc_orders_visits_vehicles_single_line_guard();
COMMIT;
