-- ============================================================================
-- Migration: 20261274_orders_budgets_company_backfill.sql
-- Depende de: 20261272_orders_budgets_provider_company.sql
--
-- Orçamentos criados antes da 20261272 ficaram com a empresa de quem cadastrou.
-- Passam a ter a empresa prestadora da OS, como os novos. Os anexos não mudam:
-- cada um guarda a própria pasta (file_path) no R2.
-- OS sem prestadora: o orçamento fica como está.
-- Aplicar no SQL Editor (sem usuário autenticado o gatilho não restringe).
-- ============================================================================

BEGIN;

-- Conferência antes: o que vai mudar.
-- SELECT b.id, b.company_id AS atual, o.provider_company_id AS nova
--   FROM public.orders_budgets b JOIN public.orders o ON o.id = b.order_id
--  WHERE o.provider_company_id IS NOT NULL AND b.company_id <> o.provider_company_id;

UPDATE public.orders_budgets b
   SET company_id = o.provider_company_id
  FROM public.orders o
 WHERE o.id = b.order_id
   AND o.provider_company_id IS NOT NULL
   AND b.company_id IS DISTINCT FROM o.provider_company_id;

COMMIT;

-- Conferência depois (0 linhas):
--   SELECT b.id FROM public.orders_budgets b JOIN public.orders o ON o.id = b.order_id
--    WHERE o.provider_company_id IS NOT NULL AND b.company_id <> o.provider_company_id;
