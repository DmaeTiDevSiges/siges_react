-- ============================================================================
-- Migration: 20261301_orders_budgets_cancel_permission.sql
-- Depende de: 20261300_orders_budgets_cancel.sql
-- Cancelar o orçamento rejeitado passa a exigir a mesma permissão de aprovar e
-- rejeitar ("ver" em orders_budgets_approve_disapprove), e não mais a de enviar.
-- Só troca a função: não precisa reiniciar o container rest.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_order_budget_cancel(p_budget_id bigint, p_comments text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me       record;
    v_budget   public.orders_budgets%ROWTYPE;
    v_order    record;
    v_comments text := NULLIF(btrim(p_comments), '');
    v_now      timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_order_budget_can_decide(v_budget.order_id) THEN
        RAISE EXCEPTION 'Sem permissão para cancelar este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'rejected' THEN
        RAISE EXCEPTION 'Só um orçamento rejeitado pode ser cancelado.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'cancelled',
           cancelled_at = v_now,
           cancelled_user_id = v_me.user_id,
           cancel_comments = v_comments
     WHERE id = p_budget_id;

    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;

    -- Quem criou + gestores (manager) do contrato da OS; nunca quem cancelou.
    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT r.user_id, v_me.user_id, u.name_short, 'Orçamento Cancelado',
           left(format('O orçamento "%s" da OS %s foi cancelado por %s.%s',
                       v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                       COALESCE(u.name_short, '—'), COALESCE(' Observação: ' || v_comments, '')), 1000),
           'Orçamento Cancelado', v_budget.order_id, v_budget.company_id, false, v_now
      FROM (
            SELECT v_budget.created_user_id AS user_id
            UNION
            SELECT m.manager_id
              FROM public.contracts_managers m
             WHERE m.contract_id = v_order.contract_id
               AND lower(m.role) = 'manager'
               AND COALESCE(m.is_deleted, false) = false
           ) r
      LEFT JOIN public.users u ON u.id = v_me.user_id
     WHERE r.user_id IS NOT NULL
       AND r.user_id IS DISTINCT FROM v_me.user_id;
END;
$$;

COMMIT;

-- Conferência (deve devolver true):
--   SELECT pg_get_functiondef('public.fn_order_budget_cancel(bigint, text)'::regprocedure) LIKE '%fc_order_budget_can_decide%';
