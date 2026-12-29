-- ==============================================================================
-- Migration: 20261289_leader_position_alerts.sql
-- WhatsApp ao líder em visita cuja posição não é atualizada há mais de 15 minutos.
--
-- O n8n (SigesLeaderPositionAlert) chama fn_leader_position_alerts_run a cada 5 min
-- e envia o que ela devolver. Não usa users_notifications: nada aparece no app.
--
-- Conta da última posição ou do início da visita, o que for mais recente.
-- Só avisa durante o expediente do líder (regime do cadastro, fn_leader_shift_due).
-- Um aviso por interrupção: outro só se chegar posição nova ou começar outra visita.
--
-- Requer 20261254_leader_busy_alerts.sql. Aplicar manualmente no SQL Editor.
-- Idempotente. Sozinha, não envia nada.
-- Testar: 20261289_leader_position_alerts_TESTE.sql
-- Reverter: 20261289_leader_position_alerts_DOWN.sql
-- Spec: docs/superpowers/specs/2026-12-27-aviso-lider-sem-posicao-whatsapp-design.md
-- ==============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_leader_shift_due(timestamp, time, time, text, date)') IS NULL THEN
        RAISE EXCEPTION 'Aplique antes 20261254_leader_busy_alerts.sql (fn_leader_shift_due ausente).';
    END IF;
END $$;

-- ── 1) Controle: uma linha por interrupção avisada ───────────────────────────
CREATE TABLE IF NOT EXISTS public.leader_position_alerts (
    user_id      bigint NOT NULL,
    ov_id        bigint NOT NULL REFERENCES public.orders_visits(id) ON DELETE CASCADE,
    reference_at timestamp without time zone NOT NULL,
    created_at   timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (user_id, ov_id, reference_at)
);

ALTER TABLE public.leader_position_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.leader_position_alerts FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.leader_position_alerts IS
    'Líderes em visita já avisados de posição parada (um aviso por interrupção). reference_at = última posição ou início da visita.';

-- ── 2) Simulação: situação de cada líder em visita ───────────────────────────
CREATE OR REPLACE FUNCTION public.fn_leader_position_alerts_preview(
    p_now timestamp without time zone DEFAULT timezone('America/Sao_Paulo', now())
)
RETURNS TABLE(
    user_id bigint, name_short text, whatsapp text, ov_id bigint, ov_mask text,
    reference_at timestamp without time zone, minutes_without_position integer, situation text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH open_visits AS (
        SELECT DISTINCT ON (u.id)
               u.id AS user_id,
               COALESCE(NULLIF(u.name_short, ''), NULLIF(u.name_full, ''))::text AS name_short,
               NULLIF(btrim(u.mobile_whatsapp), '') AS whatsapp,
               ov.id AS ov_id,
               ov.ov_mask::text AS ov_mask,
               GREATEST(t.tracker_heartbeat_at, ov.ov_started_at) AS reference_at,  -- ignora nulo
               -- Chamada com a hora atual: FIM_EXPEDIENTE = em expediente agora;
               -- LIMITE = folga ou fora do horário; nulo = cadastro pendente.
               s.reason AS shift_reason
          FROM public.orders_visits ov
          JOIN public.users u ON u.id = ov.ov_team_leader_id
          LEFT JOIN public.users_tracker t ON t.user_id = u.id
         CROSS JOIN LATERAL public.fn_leader_shift_due(
                   p_now, u.shift_start, u.shift_end, u.work_regime, u.shift_reference_date) s
         WHERE ov.ov_status_id = 1
           AND ov.ov_started_at IS NOT NULL
           AND COALESCE(ov.is_deleted, false) = false
           AND COALESCE(ov.is_canceled, false) = false
           AND COALESCE(ov.ov_is_filed, false) = false
           AND u.is_team_leader IS TRUE
           AND u.status_id = 2
         ORDER BY u.id, ov.ov_started_at DESC, ov.id DESC
    )
    SELECT v.user_id, v.name_short, v.whatsapp, v.ov_id, v.ov_mask, v.reference_at,
           floor(extract(epoch FROM p_now - v.reference_at) / 60)::integer,
           CASE WHEN v.shift_reason IS NULL THEN 'PENDENTE'
                WHEN v.whatsapp IS NULL THEN 'SEM_WHATSAPP'
                WHEN p_now - v.reference_at <= interval '15 minutes' THEN 'POSICAO_OK'
                WHEN EXISTS (SELECT 1 FROM public.leader_position_alerts a
                              WHERE a.user_id = v.user_id
                                AND a.ov_id = v.ov_id
                                AND a.reference_at = v.reference_at) THEN 'JA_AVISADO'
                WHEN v.shift_reason <> 'FIM_EXPEDIENTE' THEN 'FORA_EXPEDIENTE'
                ELSE 'AVISAR' END
      FROM open_visits v
     ORDER BY v.reference_at, v.user_id;
$$;

-- ── 3) Envio: registra o aviso e devolve número e texto para o n8n ───────────
CREATE OR REPLACE FUNCTION public.fn_leader_position_alerts_run(
    p_user_id bigint DEFAULT NULL,
    p_now     timestamp without time zone DEFAULT timezone('America/Sao_Paulo', now())
)
RETURNS TABLE(number text, msg text)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH due AS (
        SELECT p.*
          FROM public.fn_leader_position_alerts_preview(p_now) p
         WHERE p.situation = 'AVISAR'
           AND (p_user_id IS NULL OR p.user_id = p_user_id)
    ), marked AS (
        -- Execuções simultâneas: só quem inserir a linha envia.
        INSERT INTO public.leader_position_alerts (user_id, ov_id, reference_at, created_at)
        SELECT d.user_id, d.ov_id, d.reference_at, p_now FROM due d
        ON CONFLICT DO NOTHING
        RETURNING user_id
    )
    SELECT d.whatsapp,
           format('Olá, %s! A visita %s continua em andamento. Abra o SIGES para manter o registro do atendimento atualizado. Se já terminou, encerre a visita.',
                  COALESCE(d.name_short, 'líder'), COALESCE(d.ov_mask, d.ov_id::text))
      FROM due d JOIN marked m ON m.user_id = d.user_id;
$$;

-- ── 4) Permissões: nenhuma delas é do app ────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_leader_position_alerts_preview(timestamp) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_leader_position_alerts_run(bigint, timestamp) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_leader_position_alerts_preview(timestamp) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_leader_position_alerts_run(bigint, timestamp) TO service_role;

COMMENT ON FUNCTION public.fn_leader_position_alerts_run(bigint, timestamp) IS
    'Líderes em visita sem posição há mais de 15 min, no expediente (um aviso por interrupção). Registra e devolve número e texto. Chamada pelo n8n SigesLeaderPositionAlert.';

COMMIT;

NOTIFY pgrst, 'reload schema';
