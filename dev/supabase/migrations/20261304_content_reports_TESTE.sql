-- Teste da 20261304. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 2 super administradores ativos com login e de uma visita.
BEGIN;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

DO $$
DECLARE
    v_ids bigint[]; v_me bigint; v_author bigint; v_login uuid;
    v_ov bigint; v_msg bigint; v_mine bigint; v_before bigint; v_state text;
BEGIN
    SELECT array_agg(x.id) INTO v_ids FROM (
        SELECT min(u.id) AS id FROM public.users u JOIN auth.users l ON l.id = u.uuid
         WHERE u.is_admin_super AND u.status_id = 2
         GROUP BY u.uuid HAVING count(*) = 1 ORDER BY 1 LIMIT 2) x;
    SELECT max(id) INTO v_ov FROM public.orders_visits;
    IF COALESCE(cardinality(v_ids), 0) < 2 OR v_ov IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam 2 super administradores ativos ou uma visita.';
    END IF;
    v_me := v_ids[1]; v_author := v_ids[2];
    SELECT uuid INTO v_login FROM public.users WHERE id = v_me;
    PERFORM set_config('request.jwt.claim.sub', v_login::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_login, 'role', 'authenticated')::text, true);

    INSERT INTO public.orders_visits_chat (ov_id, user_id, message) VALUES (v_ov, v_author, 'texto do teste') RETURNING id INTO v_msg;
    INSERT INTO public.orders_visits_chat (ov_id, user_id, message) VALUES (v_ov, v_me, 'minha') RETURNING id INTO v_mine;
    SELECT COALESCE(max(id), 0) INTO v_before FROM public.users_notifications;

    PERFORM pg_temp.check('denuncia mensagem', public.fn_content_report_chat(v_msg, 'OFFENSIVE', '  '));
    PERFORM pg_temp.check('copia texto e autor', EXISTS (
        SELECT 1 FROM public.content_reports WHERE chat_id = v_msg AND reporter_id = v_me
           AND author_id = v_author AND content = 'texto do teste' AND comments IS NULL));
    PERFORM pg_temp.check('repetida devolve false', NOT public.fn_content_report_chat(v_msg, 'OTHER'));
    PERFORM pg_temp.check('um aviso por pessoa', (SELECT count(*) = count(DISTINCT user_id_to) AND count(*) > 0
        FROM public.users_notifications WHERE id > v_before AND type = 'chat_report'));
    PERFORM pg_temp.check('autor não é avisado', NOT EXISTS (
        SELECT 1 FROM public.users_notifications WHERE id > v_before AND type = 'chat_report' AND user_id_to = v_author));
    PERFORM pg_temp.check('sem WhatsApp', NOT EXISTS (
        SELECT 1 FROM public.users_notifications WHERE id > v_before AND type = 'chat_report' AND user_to_whatsapp IS NOT NULL));

    PERFORM pg_temp.check('denuncia Assistente', public.fn_content_report_ai(v_ov, 'resposta', 'FALSE_INFO', 'errada'));
    PERFORM pg_temp.check('Assistente repetida', NOT public.fn_content_report_ai(v_ov, 'resposta', 'OTHER'));
    PERFORM pg_temp.check('outra resposta', public.fn_content_report_ai(v_ov, 'resposta 2', 'OTHER'));

    v_state := NULL;
    BEGIN PERFORM public.fn_content_report_chat(v_mine, 'OTHER'); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('própria mensagem recusada', v_state = '22023');
    v_state := NULL;
    BEGIN PERFORM public.fn_content_report_ai(v_ov, 'x', 'INVALIDO'); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('motivo inválido recusado', v_state = '22023');

    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    v_state := NULL;
    BEGIN PERFORM public.fn_content_report_ai(v_ov, 'x', 'OTHER'); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('sem login recusado', v_state = '42501');

    PERFORM pg_temp.check('app não lê a tabela', NOT has_table_privilege('authenticated', 'public.content_reports', 'SELECT'));
    PERFORM pg_temp.check('parte comum fechada ao app', NOT has_function_privilege('authenticated',
        'public.fn_content_report_save(text,bigint,bigint,bigint,text,text,text)', 'EXECUTE'));
    PERFORM pg_temp.check('anônimo não denuncia', NOT has_function_privilege('anon',
        'public.fn_content_report_chat(bigint,text,text)', 'EXECUTE'));
END $$;

ROLLBACK;
