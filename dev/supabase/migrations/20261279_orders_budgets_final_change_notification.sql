-- ============================================================================
-- Migration: 20261279_orders_budgets_final_change_notification.sql
-- Depende de: 20261276_orders_budgets_final_proposal.sql
--
-- Botão "Notificar alterações": com o orçamento em análise, quem tem "ver" em
-- orders_budgets_send_to_approve avisa os gestores (role 'manager') do contrato
-- da OS. Com orçamento final incluído/alterado, o aviso traz o valor final;
-- sem ele, lembra que o orçamento aguarda análise.
--   1. orders_budgets.final_notified_at / final_notified_user_id
--   2. fn_order_budget_notify_final_change
-- Aplicar no SQL Editor e reiniciar o container rest.
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE public.orders_budgets
    ADD COLUMN IF NOT EXISTS final_notified_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS final_notified_user_id bigint REFERENCES public.users (id);

COMMENT ON COLUMN public.orders_budgets.final_notified_at IS
    'Último aviso aos gestores sobre o orçamento final (fn_order_budget_notify_final_change)';

CREATE OR REPLACE FUNCTION public.fn_order_budget_notify_final_change(p_budget_id bigint)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
    v_order  record;
    v_count  integer;
    v_title  text;
    v_now    timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_has_route_permission('orders_budgets_send_to_approve', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para notificar.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'waiting' THEN
        RAISE EXCEPTION 'O orçamento não está mais em análise.';
    END IF;

    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;
    -- Sem orçamento final é só um lembrete da análise (mesmo tipo do aviso de envio).
    v_title := CASE WHEN v_budget.final_total IS NOT NULL THEN 'Orçamento Final Alterado' ELSE 'Orçamento em Análise' END;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT DISTINCT m.manager_id, v_me.user_id, u.name_short, v_title,
           left(CASE WHEN v_budget.final_total IS NOT NULL THEN
                    format('O orçamento final de "%s" da OS %s foi incluído/alterado e está em análise. Valor inicial: R$ %s · Valor final: R$ %s.',
                           v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                           translate(to_char(v_budget.initial_total, 'FM999,999,999,990.00'), ',.', '.,'),
                           translate(to_char(v_budget.final_total, 'FM999,999,999,990.00'), ',.', '.,'))
                ELSE
                    format('O orçamento "%s" da OS %s aguarda análise. Valor: R$ %s.',
                           v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                           translate(to_char(v_budget.initial_total, 'FM999,999,999,990.00'), ',.', '.,'))
                END, 1000),
           v_title, v_budget.order_id, v_budget.company_id, false, v_now
      FROM public.contracts_managers m
      LEFT JOIN public.users u ON u.id = v_me.user_id
     WHERE m.contract_id = v_order.contract_id
       AND lower(m.role) = 'manager'
       AND COALESCE(m.is_deleted, false) = false
       AND m.manager_id IS DISTINCT FROM v_me.user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;

    IF v_count = 0 THEN
        RAISE EXCEPTION 'O contrato da OS não tem gestores para notificar.';
    END IF;

    UPDATE public.orders_budgets
       SET final_notified_at = v_now,
           final_notified_user_id = v_me.user_id
     WHERE id = p_budget_id;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_order_budget_notify_final_change(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_notify_final_change(bigint) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT proname FROM pg_proc WHERE proname = 'fn_order_budget_notify_final_change';  -- 1 linha
