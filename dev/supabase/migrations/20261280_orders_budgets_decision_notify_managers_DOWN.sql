-- Reverte a 20261280_orders_budgets_decision_notify_managers.sql (volta a avisar só quem criou).
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_order_budget_notify_decision(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget public.orders_budgets%ROWTYPE;
    v_mask   text;
    v_from   record;
    v_title  text;
    v_body   text;
BEGIN
    SELECT * INTO v_budget FROM public.orders_budgets WHERE id = p_budget_id;
    IF v_budget.id IS NULL OR v_budget.created_user_id IS NULL
       OR v_budget.created_user_id IS NOT DISTINCT FROM v_budget.decided_user_id
       OR v_budget.status NOT IN ('approved', 'rejected') THEN
        RETURN;
    END IF;

    SELECT o.order_mask INTO v_mask FROM public.orders o WHERE o.id = v_budget.order_id;
    SELECT u.id, u.name_short INTO v_from FROM public.users u WHERE u.id = v_budget.decided_user_id;

    IF v_budget.status = 'approved' THEN
        v_title := 'Orçamento Aprovado';
        v_body := format('O orçamento "%s" da OS %s foi aprovado%s. Valor final: R$ %s.',
                         v_budget.description, COALESCE(v_mask, v_budget.order_id::text),
                         CASE WHEN v_budget.final_source = 'new' THEN ' com novo orçamento' ELSE '' END,
                         translate(to_char(v_budget.final_total, 'FM999,999,999,990.00'), ',.', '.,'));
    ELSE
        v_title := 'Orçamento Rejeitado';
        v_body := format('O orçamento "%s" da OS %s foi rejeitado. Motivo: %s',
                         v_budget.description, COALESCE(v_mask, v_budget.order_id::text),
                         COALESCE(v_budget.decision_comments, '—'));
    END IF;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    VALUES (v_budget.created_user_id, v_from.id, v_from.name_short, v_title, left(v_body, 1000), v_title,
            v_budget.order_id, v_budget.company_id, false, timezone('America/Sao_Paulo', now()));
END;
$$;

REVOKE ALL ON FUNCTION public.fc_order_budget_notify_decision(bigint) FROM PUBLIC, anon, authenticated;

COMMIT;
