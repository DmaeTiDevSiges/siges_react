-- ============================================================================
-- Reverte a 20261277_orders_budgets_decision_notification.sql
-- (as notificações já enviadas continuam). Reiniciar o container rest depois.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_order_budget_approve(
    p_budget_id bigint, p_source text, p_services numeric, p_materials numeric, p_vehicles numeric,
    p_comments text, p_documents jsonb DEFAULT '[]'::jsonb)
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
    v_documents jsonb := COALESCE(p_documents, '[]'::jsonb);
BEGIN
    v_budget := public.fc_order_budget_lock_for_decision(p_budget_id);

    IF p_source IS NULL OR p_source NOT IN ('initial', 'new') THEN
        RAISE EXCEPTION 'Informe se está aprovando o orçamento inicial ou um novo orçamento.';
    END IF;
    IF jsonb_typeof(v_documents) <> 'array' THEN
        RAISE EXCEPTION 'Documentos inválidos.';
    END IF;

    IF p_source = 'initial' THEN
        IF jsonb_array_length(v_documents) > 0 THEN
            RAISE EXCEPTION 'Para anexar outro documento, aprove como novo orçamento.';
        END IF;
        -- Mesmo documento, mesmos valores.
        v_services  := v_budget.initial_services;
        v_materials := v_budget.initial_materials;
        v_vehicles  := v_budget.initial_vehicles;
    ELSE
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

        -- Antes de mudar a situação: o gatilho só aceita anexo 'final' em análise.
        INSERT INTO public.orders_budgets_documents
               (budget_id, stage, title, file_path, file_name, original_file_name, file_size_bytes)
        SELECT p_budget_id, 'final',
               left(COALESCE(NULLIF(btrim(d->>'title'), ''), d->>'original_file_name'), 200),
               format('companies/%s/orders/%s/budgets/%s', v_budget.company_id, v_budget.order_id, v_budget.id),
               d->>'file_name', d->>'original_file_name', (d->>'file_size_bytes')::bigint
          FROM jsonb_array_elements(v_documents) d;

        IF NOT EXISTS (SELECT 1 FROM public.orders_budgets_documents
                        WHERE budget_id = p_budget_id AND stage = 'final' AND is_deleted = false) THEN
            RAISE EXCEPTION 'Anexe o documento do novo orçamento.';
        END IF;
    END IF;

    UPDATE public.orders_budgets
       SET status = 'approved',
           final_source = p_source,
           final_services = v_services,
           final_materials = v_materials,
           final_vehicles = v_vehicles,
           decision_comments = v_comments,
           decided_at = timezone('America/Sao_Paulo', now()),
           decided_user_id = (SELECT me.user_id FROM public.fc_order_budget_user() me)
     WHERE id = p_budget_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_order_budget_reject(p_budget_id bigint, p_comments text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_comments text := NULLIF(btrim(p_comments), '');
BEGIN
    PERFORM public.fc_order_budget_lock_for_decision(p_budget_id);
    IF v_comments IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da rejeição.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'rejected',
           decision_comments = v_comments,
           decided_at = timezone('America/Sao_Paulo', now()),
           decided_user_id = (SELECT me.user_id FROM public.fc_order_budget_user() me)
     WHERE id = p_budget_id;
END;
$$;

DROP FUNCTION IF EXISTS public.fc_order_budget_notify_decision(bigint);

NOTIFY pgrst, 'reload schema';

COMMIT;
