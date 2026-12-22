-- ============================================================================
-- Migration: 20261272_orders_budgets_provider_company.sql
-- Depende de: 20261255_orders_budgets.sql, 20261271_orders_budgets_final_source.sql
-- Aplicar manualmente no SQL Editor do Supabase e reiniciar o container rest.
--
-- 1. A empresa do orçamento passa a ser sempre a prestadora da OS
--    (orders.provider_company_id), não mais a de quem cadastra. Sem prestadora,
--    a OS não recebe orçamento. Orçamentos já gravados não mudam.
-- 2. O rascunho deixa de ser exclusivo da empresa: quem enxerga o orçamento e tem
--    a permissão da rota (edit/delete) edita, anexa, envia e exclui.
-- 3. Leitura: o rascunho passa a ser visível para os mesmos que veem o enviado
--    (empresa do orçamento, cliente do contrato, gestores do contrato, super).
-- 4. Caminho da rota orders_budgets: /orders/budgets → /orders_budgets.
-- 5. Aprovar/rejeitar passa a exigir a permissão "ver" da rota nova
--    orders_budgets_approve_disapprove (antes: gestor do contrato). Super admin
--    continua liberado. Nenhum perfil recebe a permissão automaticamente.
-- 6. Enviar para análise passa a exigir a permissão "editar" da rota nova
--    orders_budgets_send_to_approve (antes: "editar" de orders_budgets).
-- Idempotente.
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'provider_company_id') THEN
        RAISE EXCEPTION 'Estrutura base ausente: orders.provider_company_id';
    END IF;
END $$;

-- ── 0) Rota de aprovar/rejeitar ───────────────────────────────────────────
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('orders_budgets_approve_disapprove', '/orders_budgets_approve_disapprove', 'Aprovar/rejeitar orçamentos da OS',
        'gavel', (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'), 33, true)
ON CONFLICT (route_key) DO NOTHING;

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available)
VALUES ('orders_budgets_send_to_approve', '/orders_budgets_send_to_approve', 'Enviar orçamentos da OS para análise',
        'send', (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'), 34, true)
ON CONFLICT (route_key) DO NOTHING;

-- ── 0b) Quem decide: permissão da rota (super admin incluso) ──────────────
CREATE OR REPLACE FUNCTION public.fc_order_budget_can_decide(p_order_id bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT public.fc_has_route_permission('orders_budgets_approve_disapprove', 'view');
$$;

-- ── 1) Leitura (p_status mantido na assinatura; não restringe mais) ────────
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
            OR public.fc_has_route_permission('orders_budgets_approve_disapprove', 'view')
            OR EXISTS (
                SELECT 1
                  FROM public.orders o
                  JOIN public.contracts c ON c.id = o.contract_id
                 WHERE o.id = p_order_id
                   AND (c.client_company_id = me.company_id
                        OR EXISTS (SELECT 1 FROM public.contracts_managers m
                                    WHERE m.contract_id = c.id
                                      AND m.manager_id = me.user_id
                                      AND COALESCE(m.is_deleted, false) = false))));
$$;

-- ── 2) Gatilho do orçamento: empresa = prestadora da OS ────────────────────
CREATE OR REPLACE FUNCTION public.fc_orders_budgets_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me       record;
    v_provider bigint;
    v_now      timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_me FROM public.fc_order_budget_user();

    IF TG_OP = 'INSERT' THEN
        SELECT o.provider_company_id INTO v_provider
          FROM public.orders o
         WHERE o.id = NEW.order_id AND COALESCE(o.is_deleted, false) = false;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'OS não encontrada.';
        END IF;
        IF v_provider IS NULL THEN
            RAISE EXCEPTION 'A OS ainda não tem empresa responsável.';
        END IF;
        NEW.company_id      := v_provider;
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

-- ── 3) Gatilho dos anexos: rascunho sem exigir a mesma empresa ─────────────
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

    IF v_budget.id IS NULL OR v_budget.is_deleted
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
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
    ELSIF v_budget.status <> 'draft' THEN
        RAISE EXCEPTION 'O orçamento não está mais em rascunho.';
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

-- ── 4) RLS do UPDATE: sem exigir a mesma empresa ───────────────────────────
DROP POLICY IF EXISTS orders_budgets_update ON public.orders_budgets;
CREATE POLICY orders_budgets_update ON public.orders_budgets
    FOR UPDATE TO authenticated
    USING (status = 'draft' AND is_deleted = false
           AND public.fc_order_budget_can_read(order_id, company_id, status)
           AND (public.fc_has_route_permission('orders_budgets', 'edit')
                OR public.fc_has_route_permission('orders_budgets', 'delete')))
    WITH CHECK (status = 'draft');

-- ── 5) Envio: sem exigir a mesma empresa; permissão da rota de envio ───────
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
    IF NOT public.fc_has_route_permission('orders_budgets_send_to_approve', 'edit') THEN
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

-- ── 6) Caminho da rota ─────────────────────────────────────────────────────
UPDATE public.cfg_routes SET route_path = '/orders_budgets'
 WHERE route_key = 'orders_budgets' AND route_path = '/orders/budgets';

COMMENT ON COLUMN public.orders_budgets.company_id IS 'Empresa prestadora da OS na data da criação (definida pelo gatilho)';

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois):
--   SELECT policyname, qual FROM pg_policies WHERE tablename = 'orders_budgets' AND policyname = 'orders_budgets_update';
--   -- deve citar fc_order_budget_can_read e não company_id = ...
--   SELECT route_key, route_path FROM public.cfg_routes WHERE route_key LIKE 'orders_budgets%';  -- 3 linhas
