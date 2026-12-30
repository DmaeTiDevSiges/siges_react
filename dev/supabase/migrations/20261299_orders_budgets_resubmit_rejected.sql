-- ============================================================================
-- Migration: 20261299_orders_budgets_resubmit_rejected.sql
-- Depende de: 20261276, 20261278, 20261279, 20261280 (orçamentos da OS)
-- Spec: docs/superpowers/specs/2026-12-30-orcamento-rejeitado-reenvio-design.md
--
-- Orçamento rejeitado: quem tem "ver" em orders_budgets_send_to_approve edita o
-- orçamento final (valores e documentos) e o reenvia para análise.
--   1. Gatilho dos anexos e fn_order_budget_propose_final aceitam 'rejected'
--   2. fn_order_budget_resubmit: rejeitado -> em análise, só com o final editado
--      depois da rejeição; avisa os gestores do contrato. O motivo da rejeição
--      (decision_*) fica gravado até a nova decisão.
-- Aplicar manualmente no SQL Editor e reiniciar o container rest.
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 1) Editar o orçamento final também no rejeitado ────────────────────────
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
    -- A trava impede que o orçamento mude de situação enquanto um anexo entra ou sai.
    SELECT * INTO v_budget FROM public.orders_budgets b WHERE b.id = NEW.budget_id FOR UPDATE;

    IF v_budget.id IS NULL OR v_budget.is_deleted
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;

    IF NEW.stage = 'final' THEN
        -- O app não grava 'final' direto (sem privilégio na coluna): só as funções.
        IF v_budget.status NOT IN ('waiting', 'rejected') THEN
            RAISE EXCEPTION 'O orçamento final só pode ser alterado com o orçamento em análise ou rejeitado.';
        END IF;
        IF NOT (public.fc_order_budget_can_decide(v_budget.order_id)
                OR public.fc_has_route_permission('orders_budgets_send_to_approve', 'view')) THEN
            RAISE EXCEPTION 'Sem permissão para alterar o orçamento final.' USING ERRCODE = '42501';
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

CREATE OR REPLACE FUNCTION public.fn_order_budget_propose_final(
    p_budget_id bigint, p_services numeric, p_materials numeric, p_vehicles numeric,
    p_documents jsonb DEFAULT '[]'::jsonb, p_remove_document_ids bigint[] DEFAULT '{}')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me        record;
    v_budget    public.orders_budgets%ROWTYPE;
    v_services  numeric(14,2) := round(p_services, 2);
    v_materials numeric(14,2) := round(p_materials, 2);
    v_vehicles  numeric(14,2) := round(p_vehicles, 2);
    v_documents jsonb := COALESCE(p_documents, '[]'::jsonb);
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_has_route_permission('orders_budgets_send_to_approve', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para alterar o orçamento final.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status NOT IN ('waiting', 'rejected') THEN
        RAISE EXCEPTION 'O orçamento final só pode ser alterado com o orçamento em análise ou rejeitado.';
    END IF;
    IF jsonb_typeof(v_documents) <> 'array' THEN
        RAISE EXCEPTION 'Documentos inválidos.';
    END IF;
    IF v_services IS NULL OR v_materials IS NULL OR v_vehicles IS NULL
       OR LEAST(v_services, v_materials, v_vehicles) < 0
       OR 'NaN' IN (v_services, v_materials, v_vehicles) THEN
        RAISE EXCEPTION 'Valores finais inválidos.';
    END IF;
    IF v_services + v_materials + v_vehicles <= 0 THEN
        RAISE EXCEPTION 'O valor final deve ser maior que zero.';
    END IF;

    UPDATE public.orders_budgets_documents
       SET is_deleted = true
     WHERE budget_id = p_budget_id AND stage = 'final' AND is_deleted = false
       AND id = ANY (COALESCE(p_remove_document_ids, '{}'));

    INSERT INTO public.orders_budgets_documents
           (budget_id, stage, title, file_path, file_name, original_file_name, file_size_bytes)
    SELECT p_budget_id, 'final',
           left(COALESCE(NULLIF(btrim(d->>'title'), ''), d->>'original_file_name'), 200),
           format('companies/%s/orders/%s/budgets/%s', v_budget.company_id, v_budget.order_id, v_budget.id),
           d->>'file_name', d->>'original_file_name', (d->>'file_size_bytes')::bigint
      FROM jsonb_array_elements(v_documents) d;

    IF NOT EXISTS (SELECT 1 FROM public.orders_budgets_documents
                    WHERE budget_id = p_budget_id AND stage = 'final' AND is_deleted = false) THEN
        RAISE EXCEPTION 'Anexe o documento do orçamento final.';
    END IF;

    UPDATE public.orders_budgets
       SET final_services = v_services,
           final_materials = v_materials,
           final_vehicles = v_vehicles,
           final_proposed_at = timezone('America/Sao_Paulo', now()),
           final_proposed_user_id = v_me.user_id
     WHERE id = p_budget_id;
END;
$$;

-- ── 2) Reenviar para análise ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_order_budget_resubmit(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me     record;
    v_budget public.orders_budgets%ROWTYPE;
    v_order  record;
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
        RAISE EXCEPTION 'Sem permissão para enviar este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'rejected' THEN
        RAISE EXCEPTION 'Só um orçamento rejeitado pode ser reenviado para análise.';
    END IF;
    IF v_budget.final_total IS NULL OR v_budget.final_proposed_at IS NULL
       OR v_budget.final_proposed_at <= v_budget.decided_at THEN
        RAISE EXCEPTION 'Edite o orçamento final antes de reenviar para análise.';
    END IF;

    -- final_notified_at: o aviso abaixo já informa os valores finais.
    UPDATE public.orders_budgets
       SET status = 'waiting',
           submitted_at = v_now,
           submitted_user_id = v_me.user_id,
           final_notified_at = v_now,
           final_notified_user_id = v_me.user_id
     WHERE id = p_budget_id;

    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT DISTINCT m.manager_id, v_me.user_id, u.name_short, 'Orçamento em Análise',
           left(format('O orçamento "%s" da OS %s foi corrigido e reenviado para análise. Valor inicial: R$ %s · Valor final: R$ %s.',
                       v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                       translate(to_char(v_budget.initial_total, 'FM999,999,999,990.00'), ',.', '.,'),
                       translate(to_char(v_budget.final_total, 'FM999,999,999,990.00'), ',.', '.,')), 1000),
           'Orçamento em Análise', v_budget.order_id, v_budget.company_id, false, v_now
      FROM public.contracts_managers m
      LEFT JOIN public.users u ON u.id = v_me.user_id
     WHERE m.contract_id = v_order.contract_id
       AND lower(m.role) = 'manager'
       AND COALESCE(m.is_deleted, false) = false
       AND m.manager_id IS DISTINCT FROM v_me.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_order_budget_resubmit(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_resubmit(bigint) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT proname FROM pg_proc WHERE proname = 'fn_order_budget_resubmit';  -- 1 linha
