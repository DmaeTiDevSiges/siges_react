-- ============================================================================
-- Reverte a 20261272_orders_budgets_provider_company.sql
-- Volta as regras para a empresa de quem cadastra (20261255 + gatilho de anexos da 20261271).
-- Orçamentos criados nesse meio-tempo mantêm a empresa gravada.
-- Reiniciar o container rest depois.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_order_budget_can_read(p_order_id bigint, p_company_id bigint, p_status text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT public.fc_has_route_permission('orders_budgets', 'view')
       AND EXISTS (
        SELECT 1
          FROM public.fc_order_budget_user() me
         WHERE me.is_super
            OR me.company_id = p_company_id
            OR (p_status <> 'draft' AND EXISTS (
                SELECT 1
                  FROM public.orders o
                  JOIN public.contracts c ON c.id = o.contract_id
                 WHERE o.id = p_order_id
                   AND (c.client_company_id = me.company_id
                        OR EXISTS (SELECT 1 FROM public.contracts_managers m
                                    WHERE m.contract_id = c.id
                                      AND m.manager_id = me.user_id
                                      AND COALESCE(m.is_deleted, false) = false)))));
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_budgets_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me  record;
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_me FROM public.fc_order_budget_user();

    IF TG_OP = 'INSERT' THEN
        IF v_me.company_id IS NULL THEN
            RAISE EXCEPTION 'Seu usuário não tem empresa cadastrada.';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.orders o
                        WHERE o.id = NEW.order_id AND COALESCE(o.is_deleted, false) = false) THEN
            RAISE EXCEPTION 'OS não encontrada.';
        END IF;
        NEW.company_id      := v_me.company_id;
        NEW.status          := 'draft';
        NEW.created_at      := v_now;
        NEW.created_user_id := v_me.user_id;
        RETURN NEW;
    END IF;

    IF NEW.is_deleted IS DISTINCT FROM OLD.is_deleted THEN
        IF NOT public.fc_has_route_permission('orders_budgets', 'delete') THEN
            RAISE EXCEPTION 'Sem permissão para excluir' USING ERRCODE = '42501';
        END IF;
        NEW.deleted_at      := CASE WHEN NEW.is_deleted THEN v_now END;
        NEW.deleted_user_id := CASE WHEN NEW.is_deleted THEN v_me.user_id END;
    END IF;

    IF (NEW.description, NEW.number, NEW.budget_date, NEW.expires_at, NEW.notes,
        NEW.initial_services, NEW.initial_materials, NEW.initial_vehicles)
       IS DISTINCT FROM
       (OLD.description, OLD.number, OLD.budget_date, OLD.expires_at, OLD.notes,
        OLD.initial_services, OLD.initial_materials, OLD.initial_vehicles)
       AND NOT public.fc_has_route_permission('orders_budgets', 'edit') THEN
        RAISE EXCEPTION 'Sem permissão para editar' USING ERRCODE = '42501';
    END IF;

    NEW.updated_at      := v_now;
    NEW.updated_user_id := v_me.user_id;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_budgets_documents_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
    v_now    timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_me FROM public.fc_order_budget_user();
    -- A trava impede que o orçamento seja enviado enquanto um anexo entra ou sai.
    SELECT * INTO v_budget FROM public.orders_budgets b WHERE b.id = NEW.budget_id FOR UPDATE;

    IF v_budget.id IS NULL OR v_budget.is_deleted THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;

    IF NEW.stage = 'final' THEN
        -- Só a fn_order_budget_approve grava 'final' (o app não tem privilégio na coluna).
        IF TG_OP <> 'INSERT' THEN
            RAISE EXCEPTION 'O novo orçamento da aprovação não pode ser alterado.';
        END IF;
        IF v_budget.status <> 'waiting' THEN
            RAISE EXCEPTION 'Este orçamento já foi decidido.';
        END IF;
        IF NOT public.fc_order_budget_can_decide(v_budget.order_id) THEN
            RAISE EXCEPTION 'Sem permissão para decidir este orçamento.' USING ERRCODE = '42501';
        END IF;
    ELSE
        IF v_budget.company_id IS DISTINCT FROM v_me.company_id THEN
            RAISE EXCEPTION 'Orçamento não encontrado.';
        END IF;
        IF v_budget.status <> 'draft' THEN
            RAISE EXCEPTION 'O orçamento não está mais em rascunho.';
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.file_path       := format('companies/%s/orders/%s/budgets/%s', v_budget.company_id, v_budget.order_id, v_budget.id);
        NEW.created_at      := v_now;
        NEW.created_user_id := v_me.user_id;
        RETURN NEW;
    END IF;

    NEW.deleted_at      := CASE WHEN NEW.is_deleted THEN v_now END;
    NEW.deleted_user_id := CASE WHEN NEW.is_deleted THEN v_me.user_id END;
    RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS orders_budgets_update ON public.orders_budgets;
CREATE POLICY orders_budgets_update ON public.orders_budgets
    FOR UPDATE TO authenticated
    USING (status = 'draft' AND is_deleted = false
           AND company_id = (SELECT me.company_id FROM public.fc_order_budget_user() me)
           AND (public.fc_has_route_permission('orders_budgets', 'edit')
                OR public.fc_has_route_permission('orders_budgets', 'delete')))
    WITH CHECK (status = 'draft'
           AND company_id = (SELECT me.company_id FROM public.fc_order_budget_user() me));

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
    IF v_budget.company_id IS DISTINCT FROM v_me.company_id
       OR NOT public.fc_has_route_permission('orders_budgets', 'edit') THEN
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

/* Mesma regra da aprovação de custos da visita: gestor do contrato ou super admin. */
CREATE OR REPLACE FUNCTION public.fc_order_budget_can_decide(p_order_id bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.fc_order_budget_user() me
         WHERE me.is_super
            OR EXISTS (SELECT 1
                         FROM public.orders o
                         JOIN public.contracts_managers m ON m.contract_id = o.contract_id
                        WHERE o.id = p_order_id
                          AND m.manager_id = me.user_id
                          AND lower(m.role) = 'manager'
                          AND COALESCE(m.is_deleted, false) = false));
$$;

DELETE FROM public.cfg_profiles_access
 WHERE route_id IN (SELECT id FROM public.cfg_routes
                     WHERE route_key IN ('orders_budgets_approve_disapprove', 'orders_budgets_send_to_approve'));
DELETE FROM public.cfg_routes WHERE route_key IN ('orders_budgets_approve_disapprove', 'orders_budgets_send_to_approve');

UPDATE public.cfg_routes SET route_path = '/orders/budgets'
 WHERE route_key = 'orders_budgets' AND route_path = '/orders_budgets';

COMMENT ON COLUMN public.orders_budgets.company_id IS 'Empresa do usuário criador na data da criação (definida pelo gatilho)';

NOTIFY pgrst, 'reload schema';

COMMIT;
