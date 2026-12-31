-- Reverte a 20261303: tolerância do expediente volta ao padrão de 30 minutos.
-- Atenção: a política de privacidade e o aviso do app não citam essa tolerância.
BEGIN;

UPDATE public.cfg_app
   SET tracker_config = COALESCE(tracker_config, '{}'::jsonb) || '{"shift_margin_min": 30}'::jsonb;

COMMIT;
