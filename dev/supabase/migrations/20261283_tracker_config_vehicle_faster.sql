-- ==============================================================================
-- Migration: 20261283_tracker_config_vehicle_faster.sql
-- Rastreamento mais rápido SÓ para quem está em veículo (cfg_app.tracker_config):
--   • sem juntar leituras (batch_s 60 → 0);
--   • envio ao andar 100 m (era 300 m) ou a cada 60 s (era 120 s);
--   • piso entre envios de 15 s (era 60 s; vale para todos os modos, mas parado e a pé
--     continuam limitados pelos próprios intervalos).
-- Parado, a pé, horário e dias não mudam.
--
-- SÓ FAZ EFEITO com um APK que declare e peça a permissão ACTIVITY_RECOGNITION
-- ("Atividade física"): sem ela, no Android 10+, o serviço trata todos como parados e o
-- modo "vehicle" nunca liga. Vale quando o rastreamento reinicia (ex.: abrir o app).
--
-- Requer 20261116_add_cfg_app_tracker_config.sql. Aplicar manualmente. Idempotente.
-- Reverter: 20261283_tracker_config_vehicle_faster_DOWN.sql
-- ==============================================================================

BEGIN;

UPDATE public.cfg_app
   SET tracker_config = COALESCE(tracker_config, '{}'::jsonb)
       || '{ "min_send_interval_s": 15 }'::jsonb
       || jsonb_build_object('vehicle', COALESCE(tracker_config->'vehicle', '{}'::jsonb)
            || '{ "send_distance_m": 100, "send_max_interval_s": 60, "batch_s": 0 }'::jsonb);

COMMIT;

-- Conferência:
--   SELECT jsonb_pretty(tracker_config) FROM public.cfg_app;
