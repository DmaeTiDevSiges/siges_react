-- ============================================================================
-- Migration: 20261275_orders_budgets_submit_view_permission.sql
-- Depende de: 20261272_orders_budgets_provider_company.sql
-- Enviar para análise passa a exigir "ver" (antes "editar") na rota
-- orders_budgets_send_to_approve. Aplicar no SQL Editor e reiniciar o rest.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_order_budget_submit(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_has_route_permission('orders_budgets_send_to_approve', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para enviar este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'draft' THEN
        RAISE EXCEPTION 'Este orçamento já foi enviado.';
    END IF;
    IF v_budget.initial_total <= 0 THEN
        RAISE EXCEPTION 'Informe ao menos um valor.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'waiting',
           submitted_at = timezone('America/Sao_Paulo', now()),
           submitted_user_id = v_me.user_id
     WHERE id = p_budget_id;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT prosrc LIKE '%''orders_budgets_send_to_approve'', ''view''%' FROM pg_proc WHERE proname = 'fn_order_budget_submit';  -- true
