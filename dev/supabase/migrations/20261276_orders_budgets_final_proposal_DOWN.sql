-- ============================================================================
-- Reverte a 20261276_orders_budgets_final_proposal.sql
-- ATENÇÃO: orçamentos em análise ou rejeitados perdem os valores finais
-- propostos; os anexos 'final' deles ficam marcados como excluídos (arquivos
-- continuam no R2). Reiniciar o container rest depois.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_order_budget_propose_final(bigint, numeric, numeric, numeric, jsonb, bigint[]);

ALTER TABLE public.orders_budgets_documents DISABLE TRIGGER trg_orders_budgets_documents_guard;
UPDATE public.orders_budgets_documents d
   SET is_deleted = true, deleted_at = timezone('America/Sao_Paulo', now())
  FROM public.orders_budgets b
 WHERE b.id = d.budget_id AND b.status <> 'approved' AND d.stage = 'final' AND d.is_deleted = false;
ALTER TABLE public.orders_budgets_documents ENABLE TRIGGER trg_orders_budgets_documents_guard;

ALTER TABLE public.orders_budgets DISABLE TRIGGER trg_orders_budgets_guard;
UPDATE public.orders_budgets
   SET final_services = NULL, final_materials = NULL, final_vehicles = NULL
 WHERE status <> 'approved' AND final_total IS NOT NULL;
ALTER TABLE public.orders_budgets ENABLE TRIGGER trg_orders_budgets_guard;

ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_final_values_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_approved_check
    CHECK ((status = 'approved') = (final_total IS NOT NULL));
ALTER TABLE public.orders_budgets DROP COLUMN IF EXISTS final_proposed_at;
ALTER TABLE public.orders_budgets DROP COLUMN IF EXISTS final_proposed_user_id;

-- Gatilho dos anexos como na 20261272.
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

-- Aprovação como na 20261271.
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
        IF jsonb_array_length(v_documents) = 0 THEN
            RAISE EXCEPTION 'Anexe o documento do novo orçamento.';
        END IF;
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

NOTIFY pgrst, 'reload schema';

COMMIT;
