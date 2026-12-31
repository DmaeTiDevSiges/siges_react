-- ============================================================================
-- Migration: 20261303_tracker_config_shift_margin_zero.sql
-- Depende de: 20261116_add_cfg_app_tracker_config.sql
-- Zera a tolerância do expediente no rastreamento (cfg_app.tracker_config).
-- Antes o Android coletava também alguns minutos antes e depois do turno
-- (padrão 30). A política de privacidade e o aviso do app dizem "durante o seu
-- expediente". Com visita aberta, a coleta continua fora do turno.
--
-- O valor 0 precisa estar gravado: sem a chave, o APK usa 30.
-- O app lê a configuração ao iniciar o rastreamento: cada aparelho passa a
-- usar o valor novo na próxima vez que o app iniciar o serviço.
-- Aplicar no SQL Editor. Idempotente.
-- Reverter: 20261303_tracker_config_shift_margin_zero_DOWN.sql
-- ============================================================================

BEGIN;

UPDATE public.cfg_app
   SET tracker_config = COALESCE(tracker_config, '{}'::jsonb) || '{"shift_margin_min": 0}'::jsonb;

COMMIT;

-- Conferência: tolerancia_min = 0; shift_only = true (ou vazio).
SELECT tracker_config->'shift_margin_min' AS tolerancia_min,
       tracker_config->'shift_only'       AS shift_only,
       tracker_config->'shift_days'       AS dias
  FROM public.cfg_app;
