-- Teste da 20261307. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 1 usuário ativo com login e de um ativo de visita.
BEGIN;

DO $$
DECLARE
    v_me bigint; v_login uuid; v_ova bigint; v_id bigint; v_count bigint; v_failed boolean;
BEGIN
    -- Sem login: o gatilho de users só deixa um super admin mudar is_admin_super.
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);

    SELECT min(u.id) INTO v_me FROM public.users u JOIN auth.users l ON l.id = u.uuid
     WHERE u.status_id = 2 AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1;
    SELECT max(id) INTO v_ova FROM public.orders_visits_assets;
    IF v_me IS NULL OR v_ova IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: usuário com login = %, ativo de visita = %.', v_me, v_ova;
    END IF;
    UPDATE public.users SET is_admin_super = true WHERE id = v_me;
    SELECT uuid INTO v_login FROM public.users WHERE id = v_me;
    PERFORM set_config('request.jwt.claim.sub', v_login::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_login, 'role', 'authenticated')::text, true);

    -- Super Admin: cria e lê, com o autor preenchido pelo banco
    SET LOCAL ROLE authenticated;
    INSERT INTO public.marketing_posts (ova_id, channel, body) VALUES (v_ova, 'linkedin', 'texto') RETURNING id INTO v_id;
    SELECT count(*) INTO v_count FROM public.marketing_posts WHERE id = v_id AND created_user_id = v_me;
    IF v_count <> 1 THEN RAISE EXCEPTION 'TESTE falhou: super não lê o que criou'; END IF;

    -- Publicar sem conferência falha
    v_failed := false;
    BEGIN
        UPDATE public.marketing_posts SET status = 'published', published_url = 'https://exemplo.com/p' WHERE id = v_id;
    EXCEPTION WHEN check_violation THEN v_failed := true;
    END;
    IF NOT v_failed THEN RAISE EXCEPTION 'TESTE falhou: publicou sem conferência'; END IF;

    -- Publicar sem link falha
    v_failed := false;
    BEGIN
        UPDATE public.marketing_posts SET status = 'published', client_authorized = true, team_authorized = true,
               ppe_ok = true, photos_safe = true WHERE id = v_id;
    EXCEPTION WHEN check_violation THEN v_failed := true;
    END;
    IF NOT v_failed THEN RAISE EXCEPTION 'TESTE falhou: publicou sem link'; END IF;

    -- Publicar completo passa e grava a data
    UPDATE public.marketing_posts SET status = 'published', published_url = 'https://exemplo.com/p', client_authorized = true,
           team_authorized = true, ppe_ok = true, photos_safe = true WHERE id = v_id;
    SELECT count(*) INTO v_count FROM public.marketing_posts WHERE id = v_id AND published_at IS NOT NULL;
    IF v_count <> 1 THEN RAISE EXCEPTION 'TESTE falhou: publicação completa'; END IF;

    -- Usuário comum: não lê nem grava
    RESET ROLE;
    UPDATE public.users SET is_admin_super = false WHERE id = v_me;
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_count FROM public.marketing_posts;
    IF v_count <> 0 THEN RAISE EXCEPTION 'TESTE falhou: usuário comum leu'; END IF;
    v_failed := false;
    BEGIN
        INSERT INTO public.marketing_posts (ova_id, channel) VALUES (v_ova, 'linkedin');
    EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
    END;
    IF NOT v_failed THEN RAISE EXCEPTION 'TESTE falhou: usuário comum gravou'; END IF;
    RESET ROLE;
END $$;

ROLLBACK;
