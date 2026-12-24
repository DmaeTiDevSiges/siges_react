-- ============================================================================
-- Reverte a 20261282_orders_budgets_files_trash.sql
-- Sem a função, o worker volta a recusar mover anexos de orçamento para a lixeira.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fc_order_budget_files_trashable(bigint, bigint, bigint);

COMMIT;
