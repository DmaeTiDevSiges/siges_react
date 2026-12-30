-- ============================================================================
-- Migration: 20261300_orders_budgets_cancel.sql
-- Depende de: 20261299_orders_budgets_resubmit_rejected.sql
-- Spec: docs/superpowers/specs/2026-12-30-orcamento-rejeitado-reenvio-design.md
--
-- Orçamento rejeitado pode ser cancelado em definitivo por quem tem "ver" em
-- orders_budgets_send_to_approve. Editar, reenviar, aprovar e rejeitar já são
-- recusados fora de 'waiting'/'rejected', então 'cancelled' não muda mais.
--   1. Situação 'cancelled' e colunas cancelled_at, cancelled_user_id, cancel_comments
--   2. fn_order_budget_cancel, com aviso aos gestores do contrato e a quem criou
-- Aplicar manualmente no SQL Editor e reiniciar o container rest.
-- Idempotente.
-- ============================================================================

BEGIN;

-- ── 1) Situação e colunas ──────────────────────────────────────────────────
ALTER TABLE public.orders_budgets
    ADD COLUMN IF NOT EXISTS cancelled_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS cancelled_user_id bigint,
    ADD COLUMN IF NOT EXISTS cancel_comments text;

-- O app usa o nome desta chave para trazer quem cancelou.
ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_cancelled_user_id_fkey;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_cancelled_user_id_fkey
    FOREIGN KEY (cancelled_user_id) REFERENCES public.users (id);

ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_status_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_status_check
    CHECK (status IN ('draft', 'waiting', 'approved', 'rejected', 'cancelled'));

ALTER TABLE public.orders_budgets DROP CONSTRAINT IF EXISTS orders_budgets_cancelled_check;
ALTER TABLE public.orders_budgets ADD CONSTRAINT orders_budgets_cancelled_check
    CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL));

COMMENT ON COLUMN public.orders_budgets.cancelled_at IS
    'Quando o orçamento rejeitado foi cancelado em definitivo (fn_order_budget_cancel)';

-- ── 2) Cancelar ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_order_budget_cancel(p_budget_id bigint, p_comments text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me       record;
    v_budget   public.orders_budgets%ROWTYPE;
    v_order    record;
    v_comments text := NULLIF(btrim(p_comments), '');
    v_now      timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    SELECT * INTO v_me FROM public.fc_order_budget_user();
    SELECT * INTO v_budget FROM public.orders_budgets b
     WHERE b.id = p_budget_id AND b.is_deleted = false FOR UPDATE;

    IF v_me.user_id IS NULL OR v_budget.id IS NULL
       OR NOT public.fc_order_budget_can_read(v_budget.order_id, v_budget.company_id, v_budget.status) THEN
        RAISE EXCEPTION 'Orçamento não encontrado.';
    END IF;
    IF NOT public.fc_has_route_permission('orders_budgets_send_to_approve', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para cancelar este orçamento.' USING ERRCODE = '42501';
    END IF;
    IF v_budget.status <> 'rejected' THEN
        RAISE EXCEPTION 'Só um orçamento rejeitado pode ser cancelado.';
    END IF;

    UPDATE public.orders_budgets
       SET status = 'cancelled',
           cancelled_at = v_now,
           cancelled_user_id = v_me.user_id,
           cancel_comments = v_comments
     WHERE id = p_budget_id;

    SELECT o.order_mask, o.contract_id INTO v_order FROM public.orders o WHERE o.id = v_budget.order_id;

    -- Quem criou + gestores (manager) do contrato da OS; nunca quem cancelou.
    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, o_id, company_id, is_read, created_at)
    SELECT r.user_id, v_me.user_id, u.name_short, 'Orçamento Cancelado',
           left(format('O orçamento "%s" da OS %s foi cancelado por %s.%s',
                       v_budget.description, COALESCE(v_order.order_mask, v_budget.order_id::text),
                       COALESCE(u.name_short, '—'), COALESCE(' Observação: ' || v_comments, '')), 1000),
           'Orçamento Cancelado', v_budget.order_id, v_budget.company_id, false, v_now
      FROM (
            SELECT v_budget.created_user_id AS user_id
            UNION
            SELECT m.manager_id
              FROM public.contracts_managers m
             WHERE m.contract_id = v_order.contract_id
               AND lower(m.role) = 'manager'
               AND COALESCE(m.is_deleted, false) = false
           ) r
      LEFT JOIN public.users u ON u.id = v_me.user_id
     WHERE r.user_id IS NOT NULL
       AND r.user_id IS DISTINCT FROM v_me.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_order_budget_cancel(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_order_budget_cancel(bigint, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência: SELECT proname FROM pg_proc WHERE proname = 'fn_order_budget_cancel';  -- 1 linha
