-- ============================================================================
-- Migration: 20261280_orders_budgets_decision_notify_managers.sql
-- Depende de: 20261277_orders_budgets_decision_notification.sql
-- Ao aprovar ou rejeitar, além de quem criou o orçamento, os demais gestores
-- (role 'manager') do contrato da OS também são notificados. Quem decidiu
-- nunca recebe. O texto passa a dizer quem decidiu.
-- Aplicar no SQL Editor e reiniciar o container rest.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_order_budget_notify_decision(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget public.orders_budgets%ROWTYPE;
    v_order  record;
    v_from   record;
    v_title  text;
    v_body   text;
BEGIN
    SELECT * INTO v_budget FROM public.orders_budgets WHERE id = p_budget_id;
    IF v_budget.id IS NULL OR v_budget.status NOT IN ('approved', 'rejected') THEN
        RETURN;
    END IF;

    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;
    SELECT u.id, u.name_short INTO v_from FROM public.users u WHERE u.id = v_budget.decided_user_id;

    IF v_budget.status = 'approved' THEN
        v_title := 'Orçamento Aprovado';
        v_body := format('O orçamento "%s" da OS %s foi aprovado%s por %s. Valor final: R$ %s.',
                         v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                         CASE WHEN v_budget.final_source = 'new' THEN ' com novo orçamento' ELSE '' END,
                         COALESCE(v_from.name_short, '—'),
                         translate(to_char(v_budget.final_total, 'FM999,999,999,990.00'), ',.', '.,'));
    ELSE
        v_title := 'Orçamento Rejeitado';
        v_body := format('O orçamento "%s" da OS %s foi rejeitado por %s. Motivo: %s',
                         v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                         COALESCE(v_from.name_short, '—'),
                         COALESCE(v_budget.decision_comments, '—'));
    END IF;

    -- Quem criou + gestores (manager) do contrato da OS; nunca quem decidiu.
    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT r.user_id, v_from.id, v_from.name_short, v_title, left(v_body, 1000), v_title,
           v_budget.order_id, v_budget.company_id, false, timezone('America/Sao_Paulo', now())
      FROM (
            SELECT v_budget.created_user_id AS user_id
            UNION
            SELECT m.manager_id
              FROM public.contracts_managers m
             WHERE v_order.contract_id IS NOT NULL
               AND m.contract_id = v_order.contract_id
               AND lower(m.role) = 'manager'
               AND COALESCE(m.is_deleted, false) = false
           ) r
     WHERE r.user_id IS NOT NULL
       AND r.user_id IS DISTINCT FROM v_budget.decided_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fc_order_budget_notify_decision(bigint) FROM PUBLIC, anon, authenticated;

COMMIT;
