-- ============================================================================
-- Reverte a 20261271_orders_budgets_final_source.sql
-- ATENÇÃO: os anexos do novo orçamento (stage = 'final') deixam de aparecer
-- (são marcados como excluídos); os arquivos continuam no R2.
-- Reiniciar o container rest depois.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_order_budget_approve(bigint, text, numeric, numeric, numeric, text, jsonb);

ALTER TABLE public.orders_budgets_documents DISABLE TRIGGER trg_orders_budgets_documents_guard;
UPDATE public.orders_budgets_documents
   SET is_deleted = true, deleted_at = timezone('America/Sao_Paulo', now())
 WHERE stage = 'final' AND is_deleted = false;
ALTER TABLE public.orders_budgets_documents ENABLE TRIGGER trg_orders_budgets_documents_guard;

-- Gatilho dos anexos como na 20261255.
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
    SELECT * INTO v_budget FROM public.orders_budgets b WHERE b.id = NEW.budget_id FOR UPDATE;

    IF v_budget.id IS NULL OR v_budget.company_id IS DISTINCT FROM v_me.company_id THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF v_budget.status <> 'draft' OR v_budget.is_deleted THEN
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

ALTER TABLE public.orders_budgets_documents DROP CONSTRAINT IF EXISTS orders_budgets_documents_stage_check;
ALTER TABLE public.orders_budgets_documents DROP COLUMN IF EXISTS stage;
ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_final_source_check;
ALTER TABLE public.orders_budgets DROP COLUMN IF EXISTS final_source;

-- Função de aprovação como na 20261255.
CREATE OR REPLACE FUNCTION public.fn_order_budget_approve(
    p_budget_id bigint, p_services numeric, p_materials numeric, p_vehicles numeric, p_comments text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget    public.orders_budgets%ROWTYPE;
    v_services  numeric(14,2) := round(p_services, 2);
    v_materials numeric(14,2) := round(p_materials, 2);
    v_vehicles  numeric(14,2) := round(p_vehicles, 2);
    v_comments  text := NULLIF(btrim(p_comments), '');
BEGIN
    v_budget := public.fc_order_budget_lock_for_decision(p_budget_id);

    IF v_services IS NULL OR v_materials IS NULL OR v_vehicles IS NULL
       OR LEAST(v_services, v_materials, v_vehicles) < 0
       OR 'NaN' IN (v_services, v_materials, v_vehicles) THEN
        RAISE EXCEPTION 'Valores finais inválidos.';
    END IF;
    IF v_services + v_materials + v_vehicles <= 0 THEN
        RAISE EXCEPTION 'O valor final deve ser maior que zero. Para recusar, use Rejeitar.';
    END IF;
    IF v_comments IS NULL
       AND (v_services, v_materials, v_vehicles)
           IS DISTINCT FROM (v_budget.initial_services, v_budget.initial_materials, v_budget.initial_vehicles) THEN
        RAISE EXCEPTION 'Justifique a diferença entre o valor inicial e o final.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'approved',
           final_services = v_services,
           final_materials = v_materials,
           final_vehicles = v_vehicles,
           decision_comments = v_comments,
           decided_at = timezone('America/Sao_Paulo', now()),
           decided_user_id = (SELECT me.user_id FROM public.fc_order_budget_user() me)
     WHERE id = p_budget_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
