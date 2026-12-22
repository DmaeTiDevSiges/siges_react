-- ============================================================================
-- Migration: 20261276_orders_budgets_final_proposal.sql
-- Depende de: 20261271, 20261272, 20261275 (orçamentos da OS)
-- Aplicar manualmente no SQL Editor do Supabase e reiniciar o container rest.
--
-- Orçamento final proposto durante a análise:
--   Com o orçamento em análise, quem tem "ver" em orders_budgets_send_to_approve
--   inclui ou edita o orçamento final: valores (serviços, materiais, transporte)
--   e documentos (stage = 'final'). A situação continua "em análise".
--   Na aprovação como "novo orçamento", os documentos já anexados contam
--   (não é preciso anexar de novo) e os valores vêm preenchidos.
--
-- Entrega:
--   1. Valores finais podem existir em análise (e continuam após rejeitar);
--      no rascunho, nunca. Aprovado continua exigindo valores finais.
--   2. orders_budgets.final_proposed_at / final_proposed_user_id
--   3. Gatilho dos anexos: anexo 'final' em análise por quem decide ou por
--      quem envia; remoção (is_deleted) do anexo 'final' também só em análise.
--   4. fn_order_budget_propose_final
--   5. fn_order_budget_approve: "novo orçamento" aceita os anexos já incluídos
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 1) Valores finais fora do aprovado ─────────────────────────────────────
ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_approved_check;
ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_final_values_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_final_values_check
    CHECK ((status <> 'approved' OR final_total IS NOT NULL)
           AND (status <> 'draft' OR final_total IS NULL));

-- ── 2) Quem propôs ─────────────────────────────────────────────────────────
ALTER TABLE public.orders_budgets
    ADD COLUMN IF NOT EXISTS final_proposed_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS final_proposed_user_id bigint REFERENCES public.users (id);

COMMENT ON COLUMN public.orders_budgets.final_proposed_at IS
    'Quando o orçamento final foi incluído/editado durante a análise (fn_order_budget_propose_final)';

-- ── 3) Gatilho dos anexos ──────────────────────────────────────────────────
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

-- ── 4) Incluir/editar o orçamento final em análise ─────────────────────────
/*
 * p_documents: [{ "title", "file_name", "original_file_name", "file_size_bytes" }]
 * dos arquivos já enviados ao R2 em companies/<empresa>/orders/<os>/budgets/<id>/.
 * p_remove_document_ids: anexos 'final' a tirar.
 */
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

-- ── 5) Aprovação: "novo orçamento" aceita os anexos já incluídos ───────────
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

REVOKE ALL ON FUNCTION public.fn_order_budget_propose_final(bigint, numeric, numeric, numeric, jsonb, bigint[])
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_propose_final(bigint, numeric, numeric, numeric, jsonb, bigint[])
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rodar depois):
--   SELECT conname FROM pg_constraint WHERE conrelid = 'public.orders_budgets'::regclass AND conname LIKE '%final%';
--   -- orders_budgets_final_values_check e orders_budgets_final_source_check
--   SELECT proname FROM pg_proc WHERE proname = 'fn_order_budget_propose_final';  -- 1 linha
