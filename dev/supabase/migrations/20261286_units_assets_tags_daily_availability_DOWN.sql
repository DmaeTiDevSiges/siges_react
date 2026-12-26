-- DOWN da 20261286. ATENÇÃO: apaga o histórico de pesos guardado desde a instalação
-- (os informes em assets_available não são tocados).
BEGIN;
DROP FUNCTION IF EXISTS public.fn_units_assets_tags_daily_availability(bigint, bigint, date);
DROP TRIGGER IF EXISTS trg_log_units_assets_tags_rate ON public.cfg_units_assets_tags;
DROP FUNCTION IF EXISTS public.fn_log_units_assets_tags_rate();
DROP INDEX IF EXISTS public.idx_assets_available_unlinked_reported;
DROP INDEX IF EXISTS public.idx_assets_available_node_reported;
DROP TABLE IF EXISTS public.logs_units_assets_tags_rates;
COMMIT;
