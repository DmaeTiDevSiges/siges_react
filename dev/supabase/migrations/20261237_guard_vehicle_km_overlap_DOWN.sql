-- Reverte 20261237_guard_vehicle_km_overlap.sql
BEGIN;
DROP TRIGGER IF EXISTS trg_orders_visits_vehicles_km_overlap_guard ON public.orders_visits_vehicles;
DROP FUNCTION IF EXISTS public.fc_orders_visits_vehicles_km_overlap_guard();
COMMIT;
