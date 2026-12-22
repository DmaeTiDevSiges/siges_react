-- ============================================================================
-- Migration: 20261271_orders_budgets_final_source.sql
-- Depende de: 20261255_orders_budgets.sql
-- Aplicar manualmente no SQL Editor do Supabase e reiniciar o container rest.
--
-- Na aprovação, quem decide informa o que está sendo aprovado:
--   'initial' — o próprio orçamento enviado (mesmos documentos e mesmos valores);
--   'new'     — um novo orçamento: anexa ao menos um documento novo e informa os
--               valores finais (justificativa obrigatória se diferirem do inicial).
--
-- Entrega:
--   1. orders_budgets.final_source            ('initial' | 'new'; só no aprovado)
--   2. orders_budgets_documents.stage         ('initial' = do envio; 'final' = da aprovação)
--   3. Gatilho dos anexos aceita anexo 'final' de quem decide, com o orçamento em análise
--   4. fn_order_budget_approve com p_source e p_documents (substitui a de 5 argumentos)
--
-- O app não tem privilégio de escrita em final_source nem em stage: só a função grava.
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 1) Colunas ─────────────────────────────────────────────────────────────
ALTER TABLE public.orders_budgets
    ADD COLUMN IF NOT EXISTS final_source text;

-- Aprovados antes desta migration: não havia anexo na aprovação.
UPDATE public.orders_budgets SET final_source = 'initial'
 WHERE status = 'approved' AND final_source IS NULL;

ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_final_source_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_final_source_check
    CHECK ((status = 'approved') = (final_source IS NOT NULL)
           AND (final_source IS NULL OR final_source IN ('initial', 'new')));

COMMENT ON COLUMN public.orders_budgets.final_source IS
    'O que foi aprovado: initial = o orçamento enviado; new = novo orçamento anexado na aprovação';

ALTER TABLE public.orders_budgets_documents
    ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'initial';

ALTER TABLE public.orders_budgets_documents DROP CONSTRAINT IF EXISTS orders_budgets_documents_stage_check;
ALTER TABLE public.orders_budgets_documents ADD CONSTRAINT orders_budgets_documents_stage_check
    CHECK (stage IN ('initial', 'final'));

COMMENT ON COLUMN public.orders_budgets_documents.stage IS
    'initial = anexado no rascunho; final = novo orçamento anexado na aprovação';

-- ── 2) Gatilho dos anexos ──────────────────────────────────────────────────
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

-- ── 3) Aprovação ───────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.fn_order_budget_approve(bigint, numeric, numeric, numeric, text);

/*
 * p_documents: [{ "title", "file_name", "original_file_name", "file_size_bytes" }]
 * dos arquivos já enviados ao R2 em companies/<empresa>/orders/<os>/budgets/<id>/.
 */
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

REVOKE ALL ON FUNCTION public.fn_order_budget_approve(bigint, text, numeric, numeric, numeric, text, jsonb)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_approve(bigint, text, numeric, numeric, numeric, text, jsonb)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois):
--   SELECT status, final_source, count(*) FROM public.orders_budgets GROUP BY 1, 2;  -- approved só com initial/new
--   SELECT pg_get_function_identity_arguments(oid) FROM pg_proc WHERE proname = 'fn_order_budget_approve'; -- 1 linha, 7 argumentos
