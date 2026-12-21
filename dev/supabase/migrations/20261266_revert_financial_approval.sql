-- ============================================================
-- Migration: Estorno da aprovação financeira de visitas
-- Date: 2026-12-21
-- Description:
--   Permite ao gestor do contrato (contracts_managers.role = 'manager')
--   ou ao admin super estornar a aprovação financeira de uma visita.
--   Os custos voltam como 'rejected', com o motivo do estorno, e a
--   contratada corrige e reenvia pelo fluxo de rejeição que já existe.
--   Spec: docs/superpowers/specs/2026-12-21-estorno-aprovacao-financeira-design.md
--
--   Conteúdo:
--     1. Colunas ov_costs_reverted_* em orders_visits
--     2. Função fc_visit_costs_revert(p_ov_id, p_reason)
--
--   A view v_orders_visits NÃO muda: a tela lê os campos de estorno
--   direto de orders_visits. Os valores aprovados antes do estorno ficam
--   na auditoria (audits_logs, trigger trg_audit_orders_visits).
--
--   Aplicação MANUAL no SQL Editor do Supabase (regra do AGENTS.md).
--   Depois: reiniciar o serviço rest no Easypanel.
--   Idempotente. Nenhum DROP ... CASCADE.
--   Teste: 20261266_revert_financial_approval_TESTE.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1. Colunas do estorno
--    Gravadas junto com ov_costs_rejected_* (mesmo instante e usuário):
--    é estorno quando ov_costs_reverted_at = ov_costs_rejected_at.
--    Não são limpas no reenvio nem na nova aprovação.
-- ------------------------------------------------------------
ALTER TABLE public.orders_visits
    ADD COLUMN IF NOT EXISTS ov_costs_reverted_at timestamp without time zone;

ALTER TABLE public.orders_visits
    ADD COLUMN IF NOT EXISTS ov_costs_reverted_user_id bigint REFERENCES public.users(id);

ALTER TABLE public.orders_visits
    ADD COLUMN IF NOT EXISTS ov_costs_reverted_reason text;

COMMENT ON COLUMN public.orders_visits.ov_costs_reverted_at IS
    'Data/hora do último estorno da aprovação financeira. Igual a ov_costs_rejected_at enquanto a rejeição vigente for o estorno.';
COMMENT ON COLUMN public.orders_visits.ov_costs_reverted_user_id IS
    'Usuário que fez o último estorno da aprovação financeira.';
COMMENT ON COLUMN public.orders_visits.ov_costs_reverted_reason IS
    'Motivo do último estorno da aprovação financeira.';

-- ------------------------------------------------------------
-- 2. Função de estorno
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fc_visit_costs_revert(p_ov_id bigint, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_user record;
    v_visit record;
    v_reason text := btrim(COALESCE(p_reason, ''));
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    SELECT id, COALESCE(is_admin_super, false) AS is_admin_super
      INTO v_user
      FROM public.users
     WHERE uuid = auth.uid();

    -- Trava a visita: dois estornos simultâneos não passam juntos.
    SELECT v.id, v.o_id, v.ov_costs_status,
           COALESCE(v.ov_is_filed, false) OR COALESCE(v.is_canceled, false) OR COALESCE(v.is_deleted, false) AS is_closed
      INTO v_visit
      FROM public.orders_visits v
     WHERE v.id = p_ov_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Visita não encontrada.';
    END IF;

    IF v_reason = '' THEN
        RAISE EXCEPTION 'Informe o motivo do estorno.';
    END IF;

    IF v_visit.ov_costs_status IS DISTINCT FROM 'approved' THEN
        RAISE EXCEPTION 'Só é possível estornar custos aprovados.';
    END IF;

    IF v_visit.is_closed THEN
        RAISE EXCEPTION 'Visita arquivada, cancelada ou excluída não aceita estorno.';
    END IF;

    IF v_user.id IS NULL OR NOT (
        v_user.is_admin_super
        OR EXISTS (
            SELECT 1
              FROM public.orders o
              JOIN public.contracts_managers cm ON cm.contract_id = o.contract_id
             WHERE o.id = v_visit.o_id
               AND cm.manager_id = v_user.id
               AND lower(cm.role) = 'manager'
               AND NOT COALESCE(cm.is_deleted, false)
        )
    ) THEN
        RAISE EXCEPTION 'Só o gestor do contrato ou o administrador pode estornar a aprovação.';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM public.orders_visits_services s
          JOIN public.orders_visits_services_invoices l ON l.ovs_id = s.id
         WHERE s.ov_id = p_ov_id
           AND NOT COALESCE(s.is_deleted, false)
    ) THEN
        RAISE EXCEPTION 'Há nota fiscal vinculada a serviço desta visita. Desvincule a nota antes de estornar.';
    END IF;

    UPDATE public.orders_visits
       SET ov_costs_status = 'rejected',
           ov_costs_rejected_at = v_now,
           ov_costs_rejected_user_id = v_user.id,
           ov_costs_rejection_reason = v_reason,
           ov_costs_reverted_at = v_now,
           ov_costs_reverted_user_id = v_user.id,
           ov_costs_reverted_reason = v_reason,
           ov_costs_approved_at = NULL,
           ov_costs_approved_user_id = NULL,
           ov_costs_approved_total = NULL,
           ov_costs_approved_services = NULL,
           ov_costs_approved_materials = NULL,
           ov_costs_approved_vehicles = NULL,
           ov_costs_vehicle_pending = false,
           ov_costs_vehicle_estimated = NULL,
           updated_at = v_now,
           updated_user_id = v_user.id
     WHERE id = p_ov_id;
END $$;

COMMENT ON FUNCTION public.fc_visit_costs_revert(bigint, text) IS
    'Estorna a aprovação financeira da visita (approved → rejected com motivo). Gestor do contrato ou admin super; recusa visita arquivada/cancelada/excluída e serviço com nota fiscal vinculada.';

REVOKE ALL ON FUNCTION public.fc_visit_costs_revert(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_visit_costs_revert(bigint, text) TO authenticated;
