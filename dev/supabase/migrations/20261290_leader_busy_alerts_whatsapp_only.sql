-- ==============================================================================
-- Migration: 20261290_leader_busy_alerts_whatsapp_only.sql
-- Aviso de visita aberta além da jornada passa a ser só por WhatsApp.
--
-- Antes, fn_leader_busy_alerts_run inseria em users_notifications (app + WhatsApp).
-- Agora registra o aviso e devolve número e texto; o n8n (SigesLeaderBusyAlert) envia.
-- Regra de horário, textos e um aviso por visita não mudam. Líder sem WhatsApp não é
-- marcado como avisado: recebe se o número for cadastrado com a visita ainda aberta.
--
-- Requer 20261254_leader_busy_alerts.sql. Aplicar manualmente no SQL Editor.
-- Idempotente. Sozinha, não envia nada.
-- Depois desta, a 20261254_leader_busy_alerts_TESTE.sql não vale mais; use:
-- Testar: 20261290_leader_busy_alerts_whatsapp_only_TESTE.sql
-- Reverter: 20261290_leader_busy_alerts_whatsapp_only_DOWN.sql
-- ==============================================================================

BEGIN;

-- O tipo de retorno muda: CREATE OR REPLACE não basta.
DROP FUNCTION IF EXISTS public.fn_leader_busy_alerts_run(timestamp, bigint);

CREATE FUNCTION public.fn_leader_busy_alerts_run(
    p_since   timestamp without time zone,
    p_user_id bigint DEFAULT NULL
)
RETURNS TABLE(number text, msg text)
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
           AND btrim(p.whatsapp) <> ''
           AND (p_user_id IS NULL OR p.user_id = p_user_id)
    ), marked AS (
        -- Execuções simultâneas: só quem inserir a linha envia.
        INSERT INTO public.leader_busy_alerts (ov_id, user_id, reason, due_at, created_at)
        SELECT d.ov_id, d.user_id, d.reason, d.due_at, v_now FROM due d
        ON CONFLICT (ov_id) DO NOTHING
        RETURNING ov_id
    )
    SELECT btrim(d.whatsapp),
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
           || ' Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere.'
      FROM due d JOIN marked m ON m.ov_id = d.ov_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) TO service_role;

COMMENT ON FUNCTION public.fn_leader_busy_alerts_run(timestamp, bigint) IS
    'Líderes com visita aberta além da jornada (um aviso por visita, vencidos desde p_since). Registra e devolve número e texto. Chamada pelo n8n SigesLeaderBusyAlert.';

COMMIT;

NOTIFY pgrst, 'reload schema';
