-- ============================================================================
-- Migration: 20261282_orders_budgets_files_trash.sql
-- Depende de: 20261255_orders_budgets.sql
-- Ao excluir um orçamento, o app move os anexos dele para a lixeira do R2
-- (trash/<caminho>, esvaziada pela regra do bucket). O worker siges-files
-- mantém os anexos de orçamento imutáveis e só aceita mover para a lixeira os
-- da pasta companies/<empresa>/orders/<OS>/budgets/<orçamento>/ quando esta
-- função confirma que esse orçamento está excluído.
-- Aplicar no SQL Editor e reiniciar o container rest.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_order_budget_files_trashable(
    p_budget_id bigint, p_order_id bigint, p_company_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1
                     FROM public.orders_budgets b
                    WHERE b.id = p_budget_id
                      AND b.order_id = p_order_id
                      AND b.company_id = p_company_id
                      AND b.is_deleted);
$$;
REVOKE ALL ON FUNCTION public.fc_order_budget_files_trashable(bigint, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_order_budget_files_trashable(bigint, bigint, bigint) TO authenticated;

COMMIT;

-- Conferência: deve listar a função.
-- SELECT proname FROM pg_proc WHERE proname = 'fc_order_budget_files_trashable';
