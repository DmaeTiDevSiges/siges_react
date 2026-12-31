-- Teste da 20261304. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 2 usuários ativos (um deles com login) e de uma visita. Os dois viram
-- super administradores só durante o teste.
BEGIN;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

DO $$
DECLARE
    v_me bigint; v_author bigint; v_login uuid;
    v_ov bigint; v_msg bigint; v_mine bigint; v_before bigint; v_state text;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);

    SELECT min(u.id) INTO v_me FROM public.users u JOIN auth.users l ON l.id = u.uuid
     WHERE u.status_id = 2 AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1;
    SELECT min(u.id) INTO v_author FROM public.users u WHERE u.status_id = 2 AND u.id <> v_me;
    SELECT max(id) INTO v_ov FROM public.orders_visits;
    IF v_me IS NULL OR v_author IS NULL OR v_ov IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: usuário com login = %, outro usuário = %, visita = %.', v_me, v_author, v_ov;
    END IF;
    -- O autor também é super: sem a exclusão dele, receberia o aviso.
    UPDATE public.users SET is_admin_super = true WHERE id IN (v_me, v_author);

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
    v_state := NULL;
    BEGIN PERFORM public.fn_content_report_ai(-1, 'x', 'OTHER'); EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; END;
    PERFORM pg_temp.check('visita inexistente recusada', v_state = '42501');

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
