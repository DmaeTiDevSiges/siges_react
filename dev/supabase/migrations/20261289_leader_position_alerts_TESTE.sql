-- Teste da 20261289. NÃO grava nem envia nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN alteraria dados reais.
-- Precisa de pelo menos uma visita aberta com líder ativo.
BEGIN;
DO $$
DECLARE
    c record; r record; v_ov bigint; v_user bigint; v_mask text; v_name text;
    v_n int; v_sit text; v_notif int;
BEGIN
    SELECT ov.id, ov.ov_team_leader_id, COALESCE(ov.ov_mask::text, ov.id::text),
           COALESCE(NULLIF(u.name_short, ''), u.name_full, 'líder')
      INTO v_ov, v_user, v_mask, v_name
      FROM public.orders_visits ov JOIN public.users u ON u.id = ov.ov_team_leader_id
     WHERE ov.ov_status_id = 1 AND u.status_id = 2 AND u.is_team_leader IS TRUE
       AND COALESCE(ov.is_deleted, false) = false
       AND COALESCE(ov.is_canceled, false) = false
       AND COALESCE(ov.ov_is_filed, false) = false
     LIMIT 1;
    IF v_ov IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: não há visita aberta com líder ativo. Rode de novo quando houver.';
    END IF;

    SELECT count(*) INTO v_notif FROM public.users_notifications WHERE ov_id = v_ov;

    -- Outras visitas abertas do líder ficam mais antigas: vale a de início mais recente.
    UPDATE public.orders_visits SET ov_started_at = '2026-12-01 08:00'
     WHERE ov_team_leader_id = v_user AND ov_status_id = 1 AND id <> v_ov;

    -- 1) Situação e envio (17/12/2026 é quinta)
    FOR c IN SELECT * FROM (VALUES
        ('vencido',            '2026-12-17 10:00'::timestamp, '2026-12-17 08:30'::timestamp, '2026-12-17 09:44'::timestamp, '08:00'::time, '18:00'::time, 'SEG_SEX'::text, NULL::date, '5551999999999'::text, 'AVISAR', 1),
        ('limite exato',       '2026-12-17 10:00', '2026-12-17 08:30', '2026-12-17 09:45', '08:00', '18:00', 'SEG_SEX', NULL, '5551999999999', 'POSICAO_OK', 0),
        ('nunca enviou',       '2026-12-17 10:00', '2026-12-17 08:30', NULL,               '08:00', '18:00', 'SEG_SEX', NULL, '5551999999999', 'AVISAR', 1),
        ('recém-iniciada',     '2026-12-17 10:00', '2026-12-17 09:55', '2026-12-16 17:00', '08:00', '18:00', 'SEG_SEX', NULL, '5551999999999', 'POSICAO_OK', 0),
        ('fora do horário',    '2026-12-17 20:00', '2026-12-17 08:30', '2026-12-17 17:00', '08:00', '18:00', 'SEG_SEX', NULL, '5551999999999', 'FORA_EXPEDIENTE', 0),
        ('sábado',             '2026-12-19 10:00', '2026-12-17 08:30', '2026-12-19 09:00', '08:00', '18:00', 'SEG_SEX', NULL, '5551999999999', 'FORA_EXPEDIENTE', 0),
        ('noite em serviço',   '2026-12-18 02:00', '2026-12-17 20:00', '2026-12-18 01:00', '19:00', '07:00', '12X36', '2026-12-17', '5551999999999', 'AVISAR', 1),
        ('noite de folga',     '2026-12-19 02:00', '2026-12-17 20:00', '2026-12-19 01:00', '19:00', '07:00', '12X36', '2026-12-17', '5551999999999', 'FORA_EXPEDIENTE', 0),
        ('regime nulo',        '2026-12-17 10:00', '2026-12-17 08:30', '2026-12-17 09:00', '08:00', '18:00', NULL, NULL, '5551999999999', 'PENDENTE', 0),
        ('12x36 sem dia ref.', '2026-12-17 10:00', '2026-12-17 08:30', '2026-12-17 09:00', '07:00', '19:00', '12X36', NULL, '5551999999999', 'PENDENTE', 0),
        ('WhatsApp nulo',      '2026-12-17 10:00', '2026-12-17 08:30', '2026-12-17 09:00', '08:00', '18:00', 'SEG_SEX', NULL, NULL, 'SEM_WHATSAPP', 0),
        ('WhatsApp vazio',     '2026-12-17 10:00', '2026-12-17 08:30', '2026-12-17 09:00', '08:00', '18:00', 'SEG_SEX', NULL, '', 'SEM_WHATSAPP', 0)
    ) t(caso, agora, ini, pos, s, e, regime, ref, zap, sit, linhas)
    LOOP
        UPDATE public.users
           SET shift_start = c.s, shift_end = c.e, work_regime = c.regime,
               shift_reference_date = c.ref, mobile_whatsapp = c.zap
         WHERE id = v_user;
        UPDATE public.orders_visits SET ov_started_at = c.ini WHERE id = v_ov;
        DELETE FROM public.leader_position_alerts WHERE user_id = v_user;
        DELETE FROM public.users_tracker WHERE user_id = v_user;
        IF c.pos IS NOT NULL THEN
            INSERT INTO public.users_tracker (user_id, tracker_heartbeat_at) VALUES (v_user, c.pos);
        END IF;

        SELECT count(*), max(p.situation) INTO v_n, v_sit
          FROM public.fn_leader_position_alerts_preview(c.agora) p WHERE p.user_id = v_user;
        IF v_n <> 1 OR v_sit IS DISTINCT FROM c.sit THEN
            RAISE EXCEPTION 'TESTE falhou (%): esperava 1 linha %, veio % linha(s) %', c.caso, c.sit, v_n, v_sit;
        END IF;
        SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, c.agora);
        IF v_n <> c.linhas THEN
            RAISE EXCEPTION 'TESTE falhou (%): esperava % aviso(s), veio %', c.caso, c.linhas, v_n;
        END IF;
    END LOOP;

    -- 2) Um aviso por interrupção
    UPDATE public.users
       SET shift_start = '08:00', shift_end = '18:00', work_regime = 'SEG_SEX',
           shift_reference_date = NULL, mobile_whatsapp = '5551999999999'
     WHERE id = v_user;
    UPDATE public.orders_visits SET ov_started_at = '2026-12-17 08:30' WHERE id = v_ov;
    DELETE FROM public.leader_position_alerts WHERE user_id = v_user;
    DELETE FROM public.users_tracker WHERE user_id = v_user;
    INSERT INTO public.users_tracker (user_id, tracker_heartbeat_at) VALUES (v_user, '2026-12-17 09:00');

    SELECT * INTO r FROM public.fn_leader_position_alerts_run(v_user, '2026-12-17 10:00');
    IF r.number IS DISTINCT FROM '5551999999999'
       OR r.msg IS DISTINCT FROM 'Olá, ' || v_name || '! A visita ' || v_mask || ' continua em andamento. Abra o SIGES para manter o registro do atendimento atualizado. Se já terminou, encerre a visita.' THEN
        RAISE EXCEPTION 'TESTE falhou: número ou texto errado: % / %', r.number, r.msg;
    END IF;

    SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, '2026-12-17 10:05');
    SELECT p.situation INTO v_sit FROM public.fn_leader_position_alerts_preview('2026-12-17 10:05') p WHERE p.user_id = v_user;
    IF v_n <> 0 OR v_sit IS DISTINCT FROM 'JA_AVISADO' THEN
        RAISE EXCEPTION 'TESTE falhou: repetiu o aviso na mesma interrupção (% / %)', v_n, v_sit;
    END IF;

    UPDATE public.users_tracker SET tracker_heartbeat_at = '2026-12-17 10:10' WHERE user_id = v_user;
    SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, '2026-12-17 10:20');
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou com posição recente'; END IF;
    SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, '2026-12-17 10:30');
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: não avisou a nova interrupção'; END IF;

    -- 3) Parou fora do expediente: avisa no início do próximo
    UPDATE public.users_tracker SET tracker_heartbeat_at = '2026-12-17 19:00' WHERE user_id = v_user;
    SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, '2026-12-17 20:00');
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: avisou fora do expediente'; END IF;
    SELECT count(*) INTO v_n FROM public.fn_leader_position_alerts_run(v_user, '2026-12-18 08:00');
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: não avisou no início do expediente'; END IF;

    -- 4) Nada aparece no app e o app não executa as funções
    IF (SELECT count(*) FROM public.users_notifications WHERE ov_id = v_ov) <> v_notif THEN
        RAISE EXCEPTION 'TESTE falhou: criou notificação no app';
    END IF;
    IF has_function_privilege('authenticated', 'public.fn_leader_position_alerts_run(bigint, timestamp)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_leader_position_alerts_run(bigint, timestamp)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_leader_position_alerts_preview(timestamp)', 'EXECUTE')
       OR has_table_privilege('authenticated', 'public.leader_position_alerts', 'SELECT') THEN
        RAISE EXCEPTION 'TESTE falhou: usuário do app tem acesso';
    END IF;
END $$;
ROLLBACK;
