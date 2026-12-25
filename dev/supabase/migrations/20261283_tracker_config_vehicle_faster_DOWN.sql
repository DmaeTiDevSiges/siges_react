-- Reverte 20261283_tracker_config_vehicle_faster.sql para os valores da 20261116.
BEGIN;

UPDATE public.cfg_app
   SET tracker_config = COALESCE(tracker_config, '{}'::jsonb)
       || '{ "min_send_interval_s": 60 }'::jsonb
       || jsonb_build_object('vehicle', COALESCE(tracker_config->'vehicle', '{}'::jsonb)
            || '{ "send_distance_m": 300, "send_max_interval_s": 120, "batch_s": 60 }'::jsonb);

COMMIT;
