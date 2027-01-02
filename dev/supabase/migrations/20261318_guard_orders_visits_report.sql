-- ==============================================================================
-- Migration: 20261318_guard_orders_visits_report.sql
-- Visita não sai do rascunho sem o registro de quem relatou e quando.
--
-- Motivo: em 28/12/2026 a visita 3327 foi passada para Reportada por fora do app
-- (audits_logs sem usuário) e chegou a Revisada sem autor nem data do relato.
--
-- 1. Corrige a visita 3327.
-- 2. Trava (vale para app, SQL Editor, n8n e service_role): exige ov_reported_at e
--    ov_reported_user_id quando a visita:
--      a) entra em Reportada (2), Revisada (3), Aprovada (5) ou Arquivada (6),
--         vinda de Rascunho (1) ou Rejeitada (4), ou já é criada nessas etapas;
--      b) já está nessas etapas e alguém tenta apagar o relato.
--
-- Visitas antigas que já passaram do rascunho sem relato NÃO ficam presas: continuam
-- podendo ser revisadas, aprovadas e editadas. Liste-as com a conferência no fim.
--
-- Aplicar manualmente no SQL Editor do Supabase. Idempotente.
-- ==============================================================================

BEGIN;

-- ── 1. Correção da visita 3327 ────────────────────────────────────────────────
-- Data: momento em que a etapa mudou para 2, segundo audits_logs.
-- Autor: o líder da visita (o histórico não registrou quem fez a mudança).
DO $$
DECLARE
    v public.orders_visits%ROWTYPE;
BEGIN
    SELECT * INTO v FROM public.orders_visits WHERE id = 3327 FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Visita 3327 não encontrada: confira se este é o banco certo.';
    END IF;

    IF v.ov_reported_at IS NOT NULL AND v.ov_reported_user_id IS NOT NULL THEN
        RAISE NOTICE 'Visita 3327 já tem relato: nada a corrigir.';
        RETURN;
    END IF;

    IF v.ov_team_leader_id IS DISTINCT FROM 100015 THEN
        RAISE EXCEPTION 'O líder da visita 3327 não é mais o 100015 (atual: %). Confira o autor do relato.', v.ov_team_leader_id;
    END IF;

    UPDATE public.orders_visits
       SET ov_reported_at      = COALESCE(ov_reported_at, timestamp '2026-12-28 13:44:49'),
           ov_reported_user_id = COALESCE(ov_reported_user_id, 100015)
     WHERE id = 3327;
END $$;

-- ── 2. Trava ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_guard_orders_visits_report()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF COALESCE(NEW.ov_processing_id, 1) NOT IN (2, 3, 5, 6)
       OR (NEW.ov_reported_at IS NOT NULL AND NEW.ov_reported_user_id IS NOT NULL) THEN
        RETURN NEW;
    END IF;

    -- Daqui em diante falta o relato. Passa só a visita antiga que já estava assim.
    IF TG_OP = 'UPDATE' THEN
        IF COALESCE(OLD.ov_processing_id, 1) IN (2, 3, 5, 6)
           AND (OLD.ov_reported_at IS NULL OR NEW.ov_reported_at IS NOT NULL)
           AND (OLD.ov_reported_user_id IS NULL OR NEW.ov_reported_user_id IS NOT NULL) THEN
            RETURN NEW;
        END IF;
    END IF;

    RAISE EXCEPTION 'A visita precisa ser reportada antes: falta a data ou o autor do relato.'
        USING ERRCODE = '23514',
              HINT = 'Use o botão Reportar do app, ou preencha ov_reported_at e ov_reported_user_id junto com a etapa.';
END;
$$;

COMMENT ON FUNCTION public.fn_guard_orders_visits_report() IS
    'Impede a visita de sair do rascunho/rejeitada sem ov_reported_at e ov_reported_user_id, e de perder o relato depois.';

DROP TRIGGER IF EXISTS trg_guard_orders_visits_report ON public.orders_visits;
CREATE TRIGGER trg_guard_orders_visits_report
BEFORE INSERT OR UPDATE OF ov_processing_id, ov_reported_at, ov_reported_user_id
ON public.orders_visits
FOR EACH ROW
EXECUTE FUNCTION public.fn_guard_orders_visits_report();

COMMIT;

-- Conferência:
--   SELECT id, ov_processing_id, ov_reported_at, ov_reported_user_id FROM public.orders_visits WHERE id = 3327;
--   SELECT tgname FROM pg_trigger WHERE tgname = 'trg_guard_orders_visits_report';
-- Visitas antigas ainda sem relato:
--   SELECT id, ov_mask, ov_processing_id, ov_team_leader_id FROM public.orders_visits
--    WHERE ov_processing_id IN (2, 3, 5, 6) AND NOT COALESCE(is_deleted, false)
--      AND (ov_reported_at IS NULL OR ov_reported_user_id IS NULL) ORDER BY id DESC;
