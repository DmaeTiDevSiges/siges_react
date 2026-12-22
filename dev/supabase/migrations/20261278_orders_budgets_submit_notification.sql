-- ============================================================================
-- Migration: 20261278_orders_budgets_submit_notification.sql
-- Depende de: 20261275_orders_budgets_submit_view_permission.sql
-- Ao enviar um orçamento para análise, os gestores (role 'manager') do contrato
-- da OS recebem notificação no app ('Orçamento em Análise', com o_id da OS).
-- Gravada na mesma transação do envio.
-- Aplicar no SQL Editor e reiniciar o container rest.
-- ============================================================================

BEGIN;

/*
 * Avisa os gestores (role 'manager') do contrato da OS que um orçamento foi
 * enviado para análise. Notificação do app (users_notifications), sem WhatsApp.
 * Quem enviou não recebe aviso, mesmo sendo gestor.
 */
CREATE OR REPLACE FUNCTION public.fc_order_budget_notify_submitted(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget public.orders_budgets%ROWTYPE;
    v_order  record;
    v_from   record;
BEGIN
    SELECT * INTO v_budget FROM public.orders_budgets WHERE id = p_budget_id;
    IF v_budget.id IS NULL OR v_budget.status <> 'waiting' THEN
        RETURN;
    END IF;
    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;
    IF v_order.contract_id IS NULL THEN
        RETURN;
    END IF;
    SELECT u.id, u.name_short INTO v_from FROM public.users u WHERE u.id = v_budget.submitted_user_id;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT DISTINCT m.manager_id, v_from.id, v_from.name_short, 'Orçamento em Análise',
           left(format('O orçamento "%s" da OS %s foi enviado para análise. Valor: R$ %s.',
                       v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                       translate(to_char(v_budget.initial_total, 'FM999,999,999,990.00'), ',.', '.,')), 1000),
           'Orçamento em Análise', v_budget.order_id, v_budget.company_id, false, timezone('America/Sao_Paulo', now())
      FROM public.contracts_managers m
     WHERE m.contract_id = v_order.contract_id
       AND lower(m.role) = 'manager'
       AND COALESCE(m.is_deleted, false) = false
       AND m.manager_id IS DISTINCT FROM v_budget.submitted_user_id;
END;
$$;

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

    PERFORM public.fc_order_budget_notify_submitted(p_budget_id);
END;
$$;

REVOKE ALL ON FUNCTION public.fc_order_budget_notify_submitted(bigint) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT proname FROM pg_proc WHERE proname = 'fc_order_budget_notify_submitted';  -- 1 linha
