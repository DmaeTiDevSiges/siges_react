-- Teste da 20261322. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 4 usuários ativos, sem visita em andamento. Empresa, equipe e perfil deles
-- mudam só durante o teste.
BEGIN;

CREATE FUNCTION pg_temp.check(p_case text, p_ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'TESTE falhou: %', p_case; END IF;
END $$;

-- Entra como a pessoa (NULL = sem login).
CREATE FUNCTION pg_temp.login(p_user_id bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid uuid;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE id = p_user_id;
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_uuid::text, ''), true);
    PERFORM set_config('request.jwt.claims', CASE WHEN v_uuid IS NULL THEN ''
        ELSE json_build_object('sub', v_uuid, 'role', 'authenticated')::text END, true);
END $$;

-- O comando precisa falhar com este código.
CREATE FUNCTION pg_temp.fails(p_case text, p_state text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_state text; v_msg text;
BEGIN
    BEGIN EXECUTE p_sql; EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE; v_msg := SQLERRM; END;
    IF v_state IS DISTINCT FROM p_state THEN
        RAISE EXCEPTION 'TESTE falhou: % (esperado %, veio % %)', p_case, p_state, COALESCE(v_state, 'sucesso'), v_msg;
    END IF;
END $$;

-- A postagem aparece no feed da pessoa? (volta a ficar sem login)
CREATE FUNCTION pg_temp.sees(p_user_id bigint, p_post_id bigint, p_scope text DEFAULT 'all') RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_feed jsonb;
BEGIN
    PERFORM pg_temp.login(p_user_id);
    v_feed := public.fn_community_feed(p_scope, NULL, NULL);
    PERFORM pg_temp.login(NULL);
    RETURN EXISTS (SELECT 1 FROM jsonb_array_elements((v_feed->'pinned') || (v_feed->'posts')) x WHERE (x->>'id')::bigint = p_post_id);
END $$;

DO $$
DECLARE
    v_ids bigint[];
    v_ana bigint; v_bia bigint; v_caio bigint; v_edu bigint;  -- mesma equipe; edu é administrador
    v_c bigint; v_t bigint; v_dep bigint; v_profile bigint; v_post bigint; v_json jsonb; v_photo text; i int;
    v_c2 bigint; v_t2 bigint; v_comment bigint;
BEGIN
    PERFORM pg_temp.login(NULL);
    SELECT array_agg(id) INTO v_ids FROM (
        SELECT u.id FROM public.users u
         WHERE u.status_id = 2 AND u.uuid IS NOT NULL
           AND NOT COALESCE(u.is_ov_in_progress, false) AND COALESCE(u.ov_id_in_progress, 0) = 0
           AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1
         ORDER BY u.id LIMIT 4) s;
    SELECT min(id) INTO v_dep FROM public.cfg_departments;
    IF COALESCE(cardinality(v_ids), 0) < 4 OR v_dep IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: precisa de 4 usuários ativos sem visita (achou %) e 1 departamento.', COALESCE(cardinality(v_ids), 0);
    END IF;
    v_ana := v_ids[1]; v_bia := v_ids[2]; v_caio := v_ids[3]; v_edu := v_ids[4];

    INSERT INTO public.cfg_companies (description) VALUES ('Teste 1') RETURNING id INTO v_c;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id) VALUES ('T1', 'T1', v_dep, v_c) RETURNING id INTO v_t;
    INSERT INTO public.cfg_profiles (description, company_id) VALUES ('Teste', v_c) RETURNING id INTO v_profile;
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view)
    SELECT v_profile, r.id, true FROM public.cfg_routes r WHERE r.route_key = 'community';
    UPDATE public.users u
       SET profile_id = v_profile, company_job_id = NULL, is_admin_super = false, is_admin = (u.id = v_edu), company_id = v_c, team_id = v_t
     WHERE u.id = ANY (v_ids);
    DELETE FROM public.community_blocks WHERE blocker_id = ANY (v_ids) OR blocked_id = ANY (v_ids);
    FOR i IN 1..4 LOOP
        PERFORM pg_temp.login(v_ids[i]);
        PERFORM public.fn_community_rules_accept();
    END LOOP;

    -- Bia e Caio vão para outra empresa: só a lista pode fazer com que vejam
    INSERT INTO public.cfg_companies (description) VALUES ('Teste 2') RETURNING id INTO v_c2;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id) VALUES ('T2', 'T2', v_dep, v_c2) RETURNING id INTO v_t2;
    UPDATE public.users SET company_id = v_c2, team_id = v_t2 WHERE id IN (v_bia, v_caio);
    PERFORM pg_temp.login(v_ana);
    v_photo := 'community/' || v_ana || '/' || gen_random_uuid() || '.webp';
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'PRIVATE', 'segredo', ARRAY[v_photo], NULL, '{}', '{}', ARRAY[v_bia, v_ana]);
    PERFORM pg_temp.check('a lista não vai para o app', NOT (public.fn_community_post_get(v_post) ? 'visible_user_ids'));
    PERFORM pg_temp.check('sugere só a lista', jsonb_array_length(public.fn_community_people('', 'PRIVATE', NULL, ARRAY[v_bia])) = 1);
    PERFORM pg_temp.check('quem foi escolhido recebe um aviso, sem o texto', (SELECT count(*) = 1 AND bool_and(body NOT LIKE '%segredo%' AND user_to_whatsapp IS NULL)
        FROM public.users_notifications WHERE type = 'community_private' AND table_id = v_post AND user_id_to = v_bia));
    PERFORM pg_temp.check('ninguém mais é avisado', NOT EXISTS (SELECT 1 FROM public.users_notifications
        WHERE type LIKE 'community%' AND table_id = v_post AND user_id_to <> v_bia AND user_id_from = v_ana));
    PERFORM pg_temp.check('autor vê', pg_temp.sees(v_ana, v_post));
    PERFORM pg_temp.check('escolhida vê', pg_temp.sees(v_bia, v_post));
    PERFORM pg_temp.check('outra pessoa não vê', NOT pg_temp.sees(v_caio, v_post));
    PERFORM pg_temp.check('administrador não vê', NOT pg_temp.sees(v_edu, v_post));

    PERFORM pg_temp.login(v_edu);
    PERFORM pg_temp.check('administrador não abre', public.fn_community_post_get(v_post) IS NULL);
    PERFORM pg_temp.check('administrador não vê a foto', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.fails('administrador não lê os comentários', '42501', format('SELECT public.fn_community_comments(%s)', v_post));
    PERFORM pg_temp.fails('administrador não denuncia o que não vê', '42501', format('SELECT public.fn_community_report(%s, NULL, NULL, %L, NULL)', v_post, 'OTHER'));
    PERFORM pg_temp.fails('administrador não exclui o que não vê', '42501', format('SELECT public.fn_community_post_delete(%s)', v_post));
    PERFORM pg_temp.fails('ninguém fixa', '42501', format('SELECT public.fn_community_post_pin(%s, true)', v_post));
    UPDATE public.users SET is_admin_super = true WHERE id = v_caio;
    PERFORM pg_temp.check('super administrador não vê', NOT pg_temp.sees(v_caio, v_post) AND NOT public.fc_community_can_view(v_caio, v_post));
    UPDATE public.users SET is_admin_super = false WHERE id = v_caio;

    -- Conversa entre os dois
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('escolhida vê a foto', public.fn_community_photo_can_view(v_photo));
    v_comment := public.fn_community_comment_save(NULL, v_post, 'oi', '{}');
    PERFORM pg_temp.login(v_edu);
    PERFORM pg_temp.fails('administrador não exclui comentário que não vê', '42501', format('SELECT public.fn_community_comment_delete(%s)', v_comment));

    -- Denúncia abre para quem modera, mas não leva ao feed
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('denuncia', public.fn_community_report(v_post, NULL, NULL, 'OFFENSIVE', NULL));
    PERFORM pg_temp.login(v_edu);
    PERFORM pg_temp.check('denunciada, o administrador abre', public.fn_community_post_get(v_post) IS NOT NULL);
    PERFORM pg_temp.check('denunciada, não entra no feed dele', NOT pg_temp.sees(v_edu, v_post));
    PERFORM pg_temp.check('denunciada, outra pessoa continua sem ver', NOT public.fc_community_can_view(v_caio, v_post));
    PERFORM pg_temp.login(v_edu);
    PERFORM pg_temp.check('denunciada, sem fixar', NOT (public.fn_community_post_get(v_post)->>'can_pin')::boolean);
    PERFORM public.fn_community_post_delete(v_post);
    PERFORM pg_temp.check('o administrador excluiu', NOT pg_temp.sees(v_bia, v_post));

    -- Menção já avisa: um aviso só
    PERFORM pg_temp.login(v_ana);
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'PRIVATE', 'oi', '{}', NULL, ARRAY[v_bia, v_caio], '{}', ARRAY[v_bia]);
    PERFORM pg_temp.check('menção só a quem vê, com um aviso', (SELECT array_agg(type || user_id_to) FROM public.users_notifications
        WHERE table_id = v_post AND type LIKE 'community%') = ARRAY['community_mention' || v_bia]);

    -- Recusas
    PERFORM pg_temp.fails('privada sem ninguém', '22023', $q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'PRIVATE', 'oi', '{}', NULL, '{}')$q$);
    PERFORM pg_temp.fails('privada só comigo', '22023',
        format($q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'PRIVATE', 'oi', '{}', NULL, '{}', '{}', ARRAY[%s]::bigint[])$q$, v_ana));
    PERFORM pg_temp.fails('lista em postagem pública', '22023',
        format($q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'ALL', 'oi', '{}', NULL, '{}', '{}', ARRAY[%s]::bigint[])$q$, v_bia));

    -- O que já existia não muda
    PERFORM pg_temp.login(v_ana);
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'GROUP', 'oi', '{}', NULL, '{}', '{}', ARRAY[v_bia]);
    PERFORM pg_temp.check('grupo: administrador continua vendo', pg_temp.sees(v_edu, v_post) AND pg_temp.sees(v_bia, v_post) AND NOT pg_temp.sees(v_caio, v_post));
    PERFORM pg_temp.login(v_ana);
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'ALL', 'oi', '{}', NULL, '{}');
    PERFORM pg_temp.check('público: todos veem', pg_temp.sees(v_edu, v_post) AND pg_temp.sees(v_bia, v_post) AND pg_temp.sees(v_caio, v_post));

    -- Bloqueio vale também no privado
    PERFORM pg_temp.login(v_ana);
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'PRIVATE', 'oi', '{}', NULL, '{}', '{}', ARRAY[v_bia]);
    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_block(v_ana, true);
    PERFORM pg_temp.check('bloqueio esconde', NOT pg_temp.sees(v_bia, v_post));
    PERFORM pg_temp.login(NULL);
END $$;

ROLLBACK;
