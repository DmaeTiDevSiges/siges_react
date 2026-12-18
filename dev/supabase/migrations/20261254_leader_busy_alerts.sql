-- ==============================================================================
-- Migration: 20261254_leader_busy_alerts.sql
-- Aviso ao líder com visita aberta além da jornada (WhatsApp + notificação no app).
--
-- O n8n (SigesLeaderBusyAlert) chama fn_leader_busy_alerts_run a cada 15 min. Ela
-- insere em users_notifications, e o gatilho n8n_whatsappUserNotification envia.
--
-- Jornada = shift_end - shift_start (vira a noite: +24h).
-- Regime (users.work_regime):
--   SEG_SEX → trabalha de segunda a sexta
--   12X36   → dia sim, dia não a partir de users.shift_reference_date
-- Visita iniciada no expediente → avisa no fim dele. Na folga/fora do horário →
-- avisa após a duração da jornada. Um único aviso por visita.
--
-- Aplicar ANTES de publicar o app (o perfil passa a gravar as colunas novas).
-- Aplicar manualmente no SQL Editor. Idempotente. Sozinha, não envia nada.
-- Testar: 20261254_leader_busy_alerts_TESTE.sql
-- Reverter: 20261254_leader_busy_alerts_DOWN.sql
-- Spec: docs/superpowers/specs/2026-12-17-aviso-lider-ocupado-whatsapp-design.md
-- ==============================================================================

BEGIN;

-- ── 1) Regime de trabalho e dia de referência do 12x36 ───────────────────────
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_regime text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS shift_reference_date date;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_work_regime_check;
ALTER TABLE public.users ADD CONSTRAINT users_work_regime_check
    CHECK (work_regime IN ('SEG_SEX', '12X36'));

-- Valor inicial dos líderes ativos, pelo expediente atual. Conferir depois com
-- diag_leader_busy_alerts.sql. Acima de 12h fica em branco (cadastro a corrigir).
UPDATE public.users u
   SET work_regime = CASE WHEN d.dur = interval '12 hours' THEN '12X36' ELSE 'SEG_SEX' END
  FROM (SELECT id, (shift_end - shift_start)
                   + CASE WHEN shift_end < shift_start THEN interval '24 hours' ELSE interval '0' END AS dur
          FROM public.users) d
 WHERE d.id = u.id
   AND u.work_regime IS NULL
   AND u.is_team_leader IS TRUE
   AND u.status_id = 2
   AND d.dur > interval '0'
   AND d.dur <= interval '12 hours';

COMMENT ON COLUMN public.users.work_regime IS
    'Regime de trabalho: SEG_SEX (segunda a sexta) ou 12X36 (dia sim, dia não). Nulo = não definido.';
COMMENT ON COLUMN public.users.shift_reference_date IS
    'Escala 12x36: um dia em que a pessoa trabalhou (no turno da noite, o dia em que ele começou).';

-- ── 2) Controle: uma linha por visita avisada ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.leader_busy_alerts (
    ov_id      bigint PRIMARY KEY REFERENCES public.orders_visits(id) ON DELETE CASCADE,
    user_id    bigint NOT NULL,
    reason     text NOT NULL CHECK (reason IN ('FIM_EXPEDIENTE', 'LIMITE')),
    due_at     timestamp without time zone NOT NULL,
    created_at timestamp without time zone NOT NULL DEFAULT timezone('America/Sao_Paulo', now())
);

ALTER TABLE public.leader_busy_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.leader_busy_alerts FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.leader_busy_alerts IS
    'Visitas cujo líder já foi avisado de visita aberta além da jornada (um aviso por visita).';

-- ── 3) Horário previsto do aviso (nulo = cadastro pendente) ──────────────────
CREATE OR REPLACE FUNCTION public.fn_leader_shift_due(
    p_started_at timestamp without time zone,
    p_start      time without time zone,
    p_end        time without time zone,
    p_regime     text,
    p_reference  date
)
RETURNS TABLE(due_at timestamp without time zone, reason text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_dur interval := p_end - p_start;
    v_end timestamp without time zone;
BEGIN
    IF v_dur < interval '0' THEN
        v_dur := v_dur + interval '24 hours';
    END IF;

    IF p_started_at IS NULL
       OR v_dur IS NULL
       OR v_dur = interval '0'
       OR p_regime IS NULL
       OR (p_regime = '12X36' AND p_reference IS NULL) THEN
        RETURN QUERY SELECT NULL::timestamp, NULL::text;
        RETURN;
    END IF;

    -- Expediente que contém o início: o de hoje ou o que começou na véspera.
    SELECT c.d + p_start + v_dur INTO v_end
      FROM (VALUES (p_started_at::date), (p_started_at::date - 1)) c(d)
     WHERE p_started_at >= c.d + p_start
       AND p_started_at <  c.d + p_start + v_dur
       AND CASE WHEN p_regime = '12X36'
                THEN (c.d - p_reference) % 2 = 0
                ELSE extract(isodow FROM c.d) < 6 END
     LIMIT 1;

    IF v_end IS NOT NULL THEN
        RETURN QUERY SELECT v_end, 'FIM_EXPEDIENTE'::text;
    ELSE
        RETURN QUERY SELECT p_started_at + v_dur, 'LIMITE'::text;
    END IF;
END;
$$;

-- ── 4) Simulação: visitas abertas e quando o líder seria avisado ─────────────
CREATE OR REPLACE FUNCTION public.fn_leader_busy_alerts_preview()
RETURNS TABLE(
    ov_id bigint, ov_mask text, o_id bigint, user_id bigint, name_short text,
    whatsapp text, started_at timestamp without time zone, shift_duration interval,
    due_at timestamp without time zone, reason text, already_alerted boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT ov.id,
           ov.ov_mask::text,
           ov.o_id,
           u.id,
           COALESCE(NULLIF(u.name_short, ''), u.name_full)::text,
           NULLIF(u.mobile_whatsapp, ''),
           ov.ov_started_at,
           (u.shift_end - u.shift_start)
             + CASE WHEN u.shift_end < u.shift_start THEN interval '24 hours' ELSE interval '0' END,
           s.due_at,
           s.reason,
           EXISTS (SELECT 1 FROM public.leader_busy_alerts a WHERE a.ov_id = ov.id)
      FROM public.orders_visits ov
      JOIN public.users u ON u.id = ov.ov_team_leader_id
     CROSS JOIN LATERAL public.fn_leader_shift_due(
               ov.ov_started_at, u.shift_start, u.shift_end, u.work_regime, u.shift_reference_date) s
     WHERE ov.ov_status_id = 1
       AND ov.ov_started_at IS NOT NULL
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
       AND u.status_id = 2
     ORDER BY s.due_at, ov.id;
$$;

-- ── 5) Envio: registra e notifica o que venceu a partir de p_since ───────────
CREATE OR REPLACE FUNCTION public.fn_leader_busy_alerts_run(
    p_since   timestamp without time zone,
    p_user_id bigint DEFAULT NULL
)
RETURNS TABLE(ov_id bigint, user_id bigint, reason text, due_at timestamp without time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_now timestamp without time zone := timezone('America/Sao_Paulo', now());
BEGIN
    IF p_since IS NULL THEN
        RAISE EXCEPTION 'Informe a data de ativação dos avisos (p_since)' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH due AS (
        SELECT p.*
          FROM public.fn_leader_busy_alerts_preview() p
         WHERE NOT p.already_alerted
           AND p.due_at >= p_since
           AND p.due_at <= v_now
           AND (p_user_id IS NULL OR p.user_id = p_user_id)
    ), marked AS (
        -- Execuções simultâneas: só quem inserir a linha notifica.
        INSERT INTO public.leader_busy_alerts (ov_id, user_id, reason, due_at, created_at)
        SELECT d.ov_id, d.user_id, d.reason, d.due_at, v_now FROM due d
        ON CONFLICT (ov_id) DO NOTHING
        RETURNING ov_id, user_id, reason, due_at
    ), notified AS (
        INSERT INTO public.users_notifications
               (user_id_to, user_id_from, title, body, type, page_target,
                o_id, ov_id, is_read, created_at, user_to_whatsapp)
        SELECT d.user_id, NULL, 'Visita em aberto',  -- sem remetente: aviso do sistema
               format('Olá, %s! ', COALESCE(d.name_short, 'líder'))
               || CASE WHEN d.reason = 'FIM_EXPEDIENTE'
                       THEN format('Seu expediente terminou e a visita %s continua aberta.',
                                   COALESCE(d.ov_mask, d.ov_id::text))
                       ELSE format('Você está na visita %s há mais de %s.',
                                   COALESCE(d.ov_mask, d.ov_id::text),
                                   CASE WHEN extract(minute FROM d.shift_duration) = 0
                                        THEN extract(hour FROM d.shift_duration)::int || ' horas'
                                        ELSE extract(hour FROM d.shift_duration)::int || 'h'
                                             || to_char(extract(minute FROM d.shift_duration), 'FM00') END)
                  END
               || ' Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere.',
               'Visita em aberto', 'visit', d.o_id, d.ov_id, false, v_now, d.whatsapp
          FROM due d JOIN marked m ON m.ov_id = d.ov_id
    )
    SELECT m.ov_id, m.user_id, m.reason, m.due_at FROM marked m;
END;
$$;

-- ── 6) Permissões: nenhuma delas é do app ────────────────────────────────────
REVOKE ALL ON FUNCTION public.fn_leader_shift_due(timestamp, time, time, text, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_leader_busy_alerts_preview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_leader_shift_due(timestamp, time, time, text, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_leader_busy_alerts_preview() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) TO service_role;

COMMENT ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) IS
    'Avisa líderes com visita aberta além da jornada (um aviso por visita, vencidos desde p_since). Chamada pelo n8n SigesLeaderBusyAlert.';

COMMIT;

NOTIFY pgrst, 'reload schema';
