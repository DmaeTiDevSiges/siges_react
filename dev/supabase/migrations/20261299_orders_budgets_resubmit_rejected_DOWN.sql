-- ============================================================================
-- Reverte a 20261299_orders_budgets_resubmit_rejected.sql
-- Orçamentos já reenviados continuam em análise. Reiniciar o container rest depois.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_order_budget_resubmit(bigint);

-- Funções como na 20261276.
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
        IF v_budget.status <> 'waiting' THEN
            RAISE EXCEPTION 'O orçamento final só pode ser alterado enquanto o orçamento está em análise.';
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
    IF v_budget.status <> 'waiting' THEN
        RAISE EXCEPTION 'O orçamento final só pode ser alterado enquanto o orçamento está em análise.';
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

NOTIFY pgrst, 'reload schema';

COMMIT;
