-- Reverte 20261120_create_flow_order_visit_asset_transition_v1.sql
-- Remove só o que aquela migration criou (sem CASCADE): o trigger de
-- arquivamento em cascata, a RPC de transição e a função de contadores.
-- Os logs já gravados em orders_visits_assets_processing_logs ficam (a tabela é
-- da migration 20261120_create_ova_processing_logs_and_rejection_reasons.sql).
-- Depois de reverter, arquivar a visita volta a NÃO arquivar os ativos.
BEGIN;

DROP TRIGGER IF EXISTS tgr_orders_visits_file_assets ON public.orders_visits;
DROP FUNCTION IF EXISTS public.fc_orders_visits_file_assets();
DROP FUNCTION IF EXISTS public.flow_order_visit_asset_transition_v1(jsonb);
DROP FUNCTION IF EXISTS public.fc_ova_sync_visit_counters(bigint);

COMMIT;

NOTIFY pgrst, 'reload schema';
