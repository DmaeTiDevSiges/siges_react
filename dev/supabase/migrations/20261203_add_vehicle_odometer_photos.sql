-- Fotos do odômetro (Km inicial e final) nos veículos da visita.
-- Aditiva: colunas novas e CREATE OR REPLACE da view (sem DROP CASCADE).

ALTER TABLE public.orders_visits_vehicles
    ADD COLUMN IF NOT EXISTS odometer_start_img_path text,
    ADD COLUMN IF NOT EXISTS odometer_start_img_name text,
    ADD COLUMN IF NOT EXISTS odometer_end_img_path text,
    ADD COLUMN IF NOT EXISTS odometer_end_img_name text;

CREATE OR REPLACE VIEW public.v_orders_visits_vehicles WITH (security_invoker='true') AS
 SELECT ovv.id,
    ovv.ov_id,
    ovv.vehicle_id,
    v.description AS vehicle_description,
    v.plates AS vehicle_plates,
    v.unit,
    ovv.recorder_start,
    ovv.recorder_end,
    ovv.amount,
    ovv.value_unit,
    ovv.value_total,
    ovv.discount,
    ovv.version_mode,
    ovv.cost_type,
    ovv.odometer_start_img_path,
    ovv.odometer_start_img_name,
    ovv.odometer_end_img_path,
    ovv.odometer_end_img_name
   FROM (public.orders_visits_vehicles ovv
     JOIN public.vehicles v ON ((v.id = ovv.vehicle_id)))
  WHERE (ovv.is_deleted = false);

NOTIFY pgrst, 'reload schema';
