-- Reverte 20261290: o aviso volta a criar notificação no app (função da 20261254).
-- ANTES: desative o fluxo SigesLeaderBusyAlert no n8n; ele espera número e texto.
BEGIN;
DROP FUNCTION IF EXISTS public.fn_leader_busy_alerts_run(timestamp, bigint);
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

REVOKE ALL ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) TO service_role;
COMMENT ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) IS
    'Avisa líderes com visita aberta além da jornada (um aviso por visita, vencidos desde p_since). Chamada pelo n8n SigesLeaderBusyAlert.';

COMMIT;
NOTIFY pgrst, 'reload schema';
