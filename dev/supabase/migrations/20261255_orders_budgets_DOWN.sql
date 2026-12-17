-- ============================================================================
-- Reverte a 20261255_orders_budgets.sql
-- ATENÇÃO: apaga os orçamentos cadastrados e os registros dos anexos (não há
-- como recuperar pelo app). Os arquivos continuam no R2.
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS public.orders_budgets_documents;
DROP FUNCTION IF EXISTS public.fn_order_budget_submit(bigint);
DROP FUNCTION IF EXISTS public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text);
DROP FUNCTION IF EXISTS public.fn_order_budget_reject(bigint, text);
DROP FUNCTION IF EXISTS public.fc_order_budget_lock_for_decision(bigint);
DROP TABLE IF EXISTS public.orders_budgets;
DROP FUNCTION IF EXISTS public.fc_orders_budgets_documents_guard();
DROP FUNCTION IF EXISTS public.fc_orders_budgets_guard();
DROP FUNCTION IF EXISTS public.fc_order_budget_can_read(bigint, bigint, text);
DROP FUNCTION IF EXISTS public.fc_order_budget_can_decide(bigint);
DROP FUNCTION IF EXISTS public.fc_order_budget_user();

DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'orders_budgets');
DELETE FROM public.cfg_routes WHERE route_key = 'orders_budgets';

NOTIFY pgrst, 'reload schema';

COMMIT;
