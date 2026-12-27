-- Teste da 20261290. NÃO grava nem envia nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN alteraria dados reais.
-- Precisa de pelo menos uma visita aberta com líder ativo.
BEGIN;
DO $$
DECLARE
    r record; v_ov bigint; v_user bigint; v_mask text; v_name text; v_n int; v_notif bigint; v_ok boolean := false;
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    BEGIN
        PERFORM * FROM public.fn_leader_busy_alerts_run(NULL);
    EXCEPTION WHEN invalid_parameter_value THEN v_ok := true;
    END;
    IF NOT v_ok THEN RAISE EXCEPTION 'TESTE falhou: aceitou p_since nulo'; END IF;

    SELECT ov.id, ov.ov_team_leader_id, COALESCE(ov.ov_mask::text, ov.id::text),
           COALESCE(NULLIF(u.name_short, ''), u.name_full, 'líder')
      INTO v_ov, v_user, v_mask, v_name
      FROM public.orders_visits ov JOIN public.users u ON u.id = ov.ov_team_leader_id
     WHERE ov.ov_status_id = 1 AND u.status_id = 2
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
     LIMIT 1;
    IF v_ov IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: não há visita aberta com líder ativo. Rode de novo quando houver.';
    END IF;
    SELECT count(*) INTO v_notif FROM public.users_notifications WHERE ov_id = v_ov;

    -- Outras visitas abertas do líder não vencem.
    UPDATE public.orders_visits SET ov_started_at = v_now
     WHERE ov_team_leader_id = v_user AND ov_status_id = 1 AND id <> v_ov;
    -- Expediente 08–18 de segunda a sexta; visita iniciada em uma segunda, há 7 a 13 dias.
    UPDATE public.users
       SET shift_start = '08:00', shift_end = '18:00', work_regime = 'SEG_SEX', mobile_whatsapp = NULL
     WHERE id = v_user;
    UPDATE public.orders_visits
       SET ov_started_at = date_trunc('week', v_now) - interval '7 days' + interval '9 hours'
     WHERE id = v_ov;
    DELETE FROM public.leader_busy_alerts WHERE ov_id = v_ov;

    -- Sem WhatsApp: não avisa nem marca como avisado
    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user);
    IF v_n <> 0 OR EXISTS (SELECT 1 FROM public.leader_busy_alerts WHERE ov_id = v_ov) THEN
        RAISE EXCEPTION 'TESTE falhou: marcou líder sem WhatsApp';
    END IF;
    UPDATE public.users SET mobile_whatsapp = '5551999999999' WHERE id = v_user;

    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('infinity', v_user);
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou visita anterior à ativação'; END IF;

    -- Fim do expediente
    SELECT * INTO r FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user);
    IF r.number IS DISTINCT FROM '5551999999999' OR r.msg IS DISTINCT FROM
       'Olá, ' || v_name || '! Seu expediente terminou e a visita ' || v_mask || ' continua aberta. Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere.' THEN
        RAISE EXCEPTION 'TESTE falhou: fim do expediente: % / %', r.number, r.msg;
    END IF;
    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user);
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou duas vezes'; END IF;

    -- Iniciada no domingo: limite de 10 horas
    DELETE FROM public.leader_busy_alerts WHERE ov_id = v_ov;
    UPDATE public.orders_visits
       SET ov_started_at = date_trunc('week', v_now) - interval '8 days' + interval '9 hours'
     WHERE id = v_ov;
    SELECT * INTO r FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user);
    IF r.msg IS DISTINCT FROM
       'Olá, ' || v_name || '! Você está na visita ' || v_mask || ' há mais de 10 horas. Se já terminou, encerre-a no SIGES. Se continua em atendimento, desconsidere.' THEN
        RAISE EXCEPTION 'TESTE falhou: limite: %', r.msg;
    END IF;

    IF (SELECT count(*) FROM public.users_notifications WHERE ov_id = v_ov) <> v_notif THEN
        RAISE EXCEPTION 'TESTE falhou: criou notificação no app';
    END IF;
    IF has_function_privilege('authenticated', 'public.fn_leader_busy_alerts_run(timestamp, bigint)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_leader_busy_alerts_run(timestamp, bigint)', 'EXECUTE') THEN
        RAISE EXCEPTION 'TESTE falhou: usuário do app tem acesso';
    END IF;
END $$;
ROLLBACK;
