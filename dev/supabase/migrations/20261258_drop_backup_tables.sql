-- ============================================================================
-- Migration: 20261258_drop_backup_tables.sql
-- Aplicar manualmente no SQL Editor do Supabase.
--
-- Apaga tabelas de backup de migrations já conferidas em produção. Elas
-- apareciam no linter (rls_enabled_no_policy) e não são usadas pelo app:
--   - bkp_20261217_visits_company_jobs  (20261217_backfill_visits_company_jobs)
--   - bkp_20261245_ovv_values           (20261245_round_vehicle_km_values)
--   - materials_bkp_empresa20           (backup manual, sem migration)
--
-- SEM VOLTA: os dados somem e a 20261217_backfill_visits_company_jobs_DOWN.sql
-- deixa de funcionar. Não há DOWN para esta migration.
--
-- Sem CASCADE: se alguma view ou função depender de uma dessas tabelas, o
-- Postgres recusa e nada é apagado (transação única).
-- ============================================================================

-- Opcional, antes de aplicar: ver o tamanho de cada uma.
-- SELECT c.relname, c.reltuples::bigint AS linhas_aprox,
--        pg_size_pretty(pg_total_relation_size(c.oid)) AS tamanho
--   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--  WHERE n.nspname = 'public'
--    AND c.relname IN ('bkp_20261217_visits_company_jobs', 'bkp_20261245_ovv_values', 'materials_bkp_empresa20');

BEGIN;

DROP TABLE IF EXISTS public.bkp_20261217_visits_company_jobs;
DROP TABLE IF EXISTS public.bkp_20261245_ovv_values;
DROP TABLE IF EXISTS public.materials_bkp_empresa20;

COMMIT;

-- Conferência: deve voltar vazio.
-- SELECT tablename FROM pg_tables
--  WHERE schemaname = 'public'
--    AND tablename IN ('bkp_20261217_visits_company_jobs', 'bkp_20261245_ovv_values', 'materials_bkp_empresa20');
