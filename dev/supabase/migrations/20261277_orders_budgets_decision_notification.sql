-- ============================================================================
-- Migration: 20261277_orders_budgets_decision_notification.sql
-- Depende de: 20261276_orders_budgets_final_proposal.sql
-- Ao aprovar ou rejeitar, quem criou o orçamento recebe uma notificação no app
-- (users_notifications, tipo 'Orçamento Aprovado' / 'Orçamento Rejeitado', com
-- o_id da OS). Gravada na mesma transação da decisão.
-- Aplicar no SQL Editor e reiniciar o container rest.
-- ============================================================================

BEGIN;

/*
 * Avisa quem criou o orçamento que ele foi decidido (aprovado ou rejeitado).
 * Notificação do app (users_notifications), como as de compra; sem WhatsApp.
 * Quem decide o próprio orçamento não recebe aviso.
 */
CREATE OR REPLACE FUNCTION public.fc_order_budget_notify_decision(p_budget_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_budget public.orders_budgets%ROWTYPE;
    v_mask   text;
    v_from   record;
    v_title  text;
    v_body   text;
BEGIN
    SELECT * INTO v_budget FROM public.orders_budgets WHERE id = p_budget_id;
    IF v_budget.id IS NULL OR v_budget.created_user_id IS NULL
       OR v_budget.created_user_id IS NOT DISTINCT FROM v_budget.decided_user_id
       OR v_budget.status NOT IN ('approved', 'rejected') THEN
        RETURN;
    END IF;

    SELECT o.order_mask INTO v_mask FROM public.orders o WHERE o.id = v_budget.order_id;
    SELECT u.id, u.name_short INTO v_from FROM public.users u WHERE u.id = v_budget.decided_user_id;

    IF v_budget.status = 'approved' THEN
        v_title := 'Orçamento Aprovado';
        v_body := format('O orçamento "%s" da OS %s foi aprovado%s. Valor final: R$ %s.',
                         v_budget.description, COALESCE(v_mask, v_budget.order_id::text),
                         CASE WHEN v_budget.final_source = 'new' THEN ' com novo orçamento' ELSE '' END,
                         translate(to_char(v_budget.final_total, 'FM999,999,999,990.00'), ',.', '.,'));
    ELSE
        v_title := 'Orçamento Rejeitado';
        v_body := format('O orçamento "%s" da OS %s foi rejeitado. Motivo: %s',
                         v_budget.description, COALESCE(v_mask, v_budget.order_id::text),
                         COALESCE(v_budget.decision_comments, '—'));
    END IF;

    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    VALUES (v_budget.created_user_id, v_from.id, v_from.name_short, v_title, left(v_body, 1000), v_title,
            v_budget.order_id, v_budget.company_id, false, timezone('America/Sao_Paulo', now()));
END;
$$;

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

    PERFORM public.fc_order_budget_notify_decision(p_budget_id);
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

    PERFORM public.fc_order_budget_notify_decision(p_budget_id);
END;
$$;

REVOKE ALL ON FUNCTION public.fc_order_budget_notify_decision(bigint) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT proname FROM pg_proc WHERE proname = 'fc_order_budget_notify_decision';  -- 1 linha
