-- Teste da 20261254. NÃO grava nem envia nada: tudo é desfeito. Sucesso = nenhum erro.
BEGIN;
DO $$
DECLARE
    c record; r record; v_ov bigint; v_user bigint; v_n int; v_notif int; v_ok boolean := false;
BEGIN
    -- 1) Cálculo do horário (17/12/2026 é quinta)
    FOR c IN SELECT * FROM (VALUES
        ('2026-12-14 08:00'::timestamp, '08:00'::time, '18:00'::time, 'SEG_SEX'::text, NULL::date, '2026-12-14 18:00'::timestamp, 'FIM_EXPEDIENTE'),
        ('2026-12-14 15:00', '08:00', '18:00', 'SEG_SEX', NULL, '2026-12-14 18:00', 'FIM_EXPEDIENTE'),
        ('2026-12-14 18:00', '08:00', '18:00', 'SEG_SEX', NULL, '2026-12-15 04:00', 'LIMITE'),
        ('2026-12-19 09:00', '08:00', '18:00', 'SEG_SEX', NULL, '2026-12-19 19:00', 'LIMITE'),
        ('2026-12-17 15:00', '07:00', '19:00', '12X36', '2026-12-17', '2026-12-17 19:00', 'FIM_EXPEDIENTE'),
        ('2026-12-18 02:00', '19:00', '07:00', '12X36', '2026-12-17', '2026-12-18 07:00', 'FIM_EXPEDIENTE'),
        ('2026-12-18 09:00', '07:00', '19:00', '12X36', '2026-12-17', '2026-12-18 21:00', 'LIMITE'),
        ('2026-12-15 15:00', '07:00', '19:00', '12X36', '2026-12-17', '2026-12-15 19:00', 'FIM_EXPEDIENTE'),
        ('2026-12-31 10:00', '07:00', '19:00', '12X36', '2026-12-17', '2026-12-31 19:00', 'FIM_EXPEDIENTE'),
        ('2027-01-01 10:00', '07:00', '19:00', '12X36', '2026-12-17', '2027-01-01 22:00', 'LIMITE'),
        ('2027-01-02 10:00', '07:00', '19:00', '12X36', '2026-12-17', '2027-01-02 19:00', 'FIM_EXPEDIENTE'),
        -- o regime manda, não a duração: 12h de segunda a sexta e 10h alternando
        ('2026-12-18 09:00', '07:00', '19:00', 'SEG_SEX', NULL, '2026-12-18 19:00', 'FIM_EXPEDIENTE'),
        ('2026-12-19 09:00', '08:00', '18:00', '12X36', '2026-12-17', '2026-12-19 18:00', 'FIM_EXPEDIENTE'),
        -- pendentes
        ('2026-12-17 15:00', '07:00', '19:00', '12X36', NULL, NULL, NULL),
        ('2026-12-17 15:00', '08:00', '18:00', NULL, NULL, NULL, NULL),
        ('2026-12-17 15:00', '08:00', '08:00', 'SEG_SEX', NULL, NULL, NULL),
        ('2026-12-17 15:00', NULL, '18:00', 'SEG_SEX', NULL, NULL, NULL)
    ) t(ini, s, e, regime, ref, due, motivo)
    LOOP
        SELECT * INTO r FROM public.fn_leader_shift_due(c.ini, c.s, c.e, c.regime, c.ref);
        IF r.due_at IS DISTINCT FROM c.due OR r.reason IS DISTINCT FROM c.motivo THEN
            RAISE EXCEPTION 'TESTE falhou: início % expediente %–% % ref %: esperava % %, veio % %',
                c.ini, c.s, c.e, c.regime, c.ref, c.due, c.motivo, r.due_at, r.reason;
        END IF;
    END LOOP;

    -- 2) Data de ativação é obrigatória
    BEGIN
        PERFORM * FROM public.fn_leader_busy_alerts_run(NULL);
    EXCEPTION WHEN invalid_parameter_value THEN v_ok := true;
    END;
    IF NOT v_ok THEN RAISE EXCEPTION 'TESTE falhou: aceitou p_since nulo'; END IF;

    -- 3) Envio, com uma visita aberta real (tudo é desfeito no ROLLBACK)
    SELECT ov.id, ov.ov_team_leader_id INTO v_ov, v_user
      FROM public.orders_visits ov JOIN public.users u ON u.id = ov.ov_team_leader_id
     WHERE ov.ov_status_id = 1 AND u.status_id = 2
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
     LIMIT 1;
    IF v_ov IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: cálculo OK, mas não há visita aberta para testar o envio. Rode de novo quando houver.';
    END IF;

    UPDATE public.users
       SET shift_start = '08:00', shift_end = '18:00', work_regime = 'SEG_SEX', mobile_whatsapp = NULL
     WHERE id = v_user;
    UPDATE public.orders_visits
       SET ov_started_at = timezone('America/Sao_Paulo', now()) - interval '3 days'
     WHERE id = v_ov;
    DELETE FROM public.leader_busy_alerts WHERE ov_id = v_ov;
    SELECT count(*) INTO v_notif FROM public.users_notifications WHERE ov_id = v_ov;

    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('infinity', v_user);
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou visita anterior à ativação'; END IF;

    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user) x WHERE x.ov_id = v_ov;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: esperava 1 aviso, veio %', v_n; END IF;

    SELECT count(*) INTO v_n FROM public.users_notifications
     WHERE ov_id = v_ov AND user_id_to = v_user AND type = 'Visita em aberto' AND user_to_whatsapp IS NULL
       AND user_id_from IS NULL  -- aviso do sistema: o app só anuncia a chegada se não for do próprio usuário
       AND body LIKE 'Olá, %encerre-a no SIGES.%';
    IF v_n <> 1 OR (SELECT count(*) FROM public.users_notifications WHERE ov_id = v_ov) <> v_notif + 1 THEN
        RAISE EXCEPTION 'TESTE falhou: notificação não criada corretamente';
    END IF;

    SELECT count(*) INTO v_n FROM public.fn_leader_busy_alerts_run('2000-01-01', v_user);
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou duas vezes'; END IF;
END $$;
ROLLBACK;
