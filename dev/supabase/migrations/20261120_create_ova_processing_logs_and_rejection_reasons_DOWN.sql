-- Reverte 20261120_create_ova_processing_logs_and_rejection_reasons.sql
-- Remove só o que aquela migration criou (sem CASCADE). Os dados do histórico
-- e dos motivos são perdidos.
BEGIN;

ALTER TABLE public.orders_visits_assets
    DROP COLUMN IF EXISTS disapproved_reason_id,
    DROP COLUMN IF EXISTS filed_user_id,
    DROP COLUMN IF EXISTS filed_at;

DROP TABLE IF EXISTS public.orders_visits_assets_processing_logs;
DROP TABLE IF EXISTS public.cfg_orders_visits_assets_rejection_reasons;

COMMIT;

NOTIFY pgrst, 'reload schema';
