-- Teste da 20261317. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 3 usuários ativos, sem visita em andamento. O perfil deles muda só durante o teste.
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

CREATE FUNCTION pg_temp.photo(p_user_id bigint) RETURNS text LANGUAGE sql VOLATILE AS $$
    SELECT 'community/' || p_user_id || '/' || gen_random_uuid() || '.webp'
$$;

DO $$
DECLARE
    v_ids bigint[]; v_ana bigint; v_bia bigint; v_caio bigint; v_post bigint; v_profile bigint; v_id bigint;
    v_photo text; v_other text; v_comment bigint; v_days int; v_case text; v_deleted text; v_reported text; v_expected boolean; v_json jsonb;
BEGIN
    SELECT array_agg(id) INTO v_ids FROM (
        SELECT u.id FROM public.users u
         WHERE u.status_id = 2 AND u.uuid IS NOT NULL
           AND NOT COALESCE(u.is_ov_in_progress, false) AND COALESCE(u.ov_id_in_progress, 0) = 0
           AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1
         ORDER BY u.id LIMIT 3) s;
    IF COALESCE(cardinality(v_ids), 0) < 3 THEN
        RAISE EXCEPTION 'TESTE incompleto: precisa de 3 usuários ativos sem visita.';
    END IF;
    v_ana := v_ids[1]; v_bia := v_ids[2]; v_caio := v_ids[3];

    INSERT INTO public.cfg_profiles (description, company_id)
    SELECT 'Teste', min(c.id) FROM public.cfg_companies c RETURNING id INTO v_profile;
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view)
    SELECT v_profile, r.id, true FROM public.cfg_routes r WHERE r.route_key = 'community';
    UPDATE public.users SET profile_id = v_profile, company_job_id = NULL, is_admin = false, is_admin_super = false
     WHERE id = ANY (v_ids);
    DELETE FROM public.community_blocks WHERE blocker_id = ANY (v_ids) AND blocked_id = ANY (v_ids);
    FOREACH v_id IN ARRAY v_ids LOOP
        PERFORM pg_temp.login(v_id);
        PERFORM public.fn_community_rules_accept();
    END LOOP;
    INSERT INTO public.community_posts (client_uuid, author_id, audience, body)
    VALUES (gen_random_uuid(), v_ana, 'ALL', 'segredo-do-texto') RETURNING id INTO v_post;

    v_photo := pg_temp.photo(v_bia);
    v_other := pg_temp.photo(v_bia);

    -- ── Gravar ──────────────────────────────────────────────────────────────
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('app antigo, sem p_photos', public.fn_community_comment_save(
        p_comment_id => NULL, p_post_id => v_post, p_body => 'só texto', p_mention_ids => '{}') IS NOT NULL);
    v_comment := public.fn_community_comment_save(NULL, v_post, ' ', '{}', ARRAY[v_photo]);
    v_json := public.fn_community_comments(v_post);
    PERFORM pg_temp.check('comentário só com foto', v_json->1->>'body' = '' AND v_json->1->'photos' = jsonb_build_array(v_photo));
    PERFORM pg_temp.check('comentário só com texto', v_json->0->'photos' = '[]');
    PERFORM pg_temp.check('nova tentativa não duplica',
        public.fn_community_comment_save(NULL, v_post, '', '{}', ARRAY[v_photo]) = v_comment
        AND jsonb_array_length(public.fn_community_comments(v_post)) = 2);
    PERFORM pg_temp.fails('sem texto e sem foto', '22023', format($q$SELECT public.fn_community_comment_save(NULL, %s, ' ', '{}', '{}')$q$, v_post));
    PERFORM pg_temp.fails('foto já usada', '22023', format($q$SELECT public.fn_community_comment_save(NULL, %s, 'x', '{}', ARRAY[%L])$q$, v_post, v_photo));
    PERFORM pg_temp.fails('foto de outra pessoa', '22023',
        format($q$SELECT public.fn_community_comment_save(NULL, %s, 'x', '{}', ARRAY[%L])$q$, v_post, pg_temp.photo(v_ana)));
    PERFORM pg_temp.fails('5 fotos', '22023', format($q$SELECT public.fn_community_comment_save(NULL, %s, 'x', '{}',
        ARRAY(SELECT pg_temp.photo(%s) FROM generate_series(1, 5)))$q$, v_post, v_bia));

    -- ── Editar ──────────────────────────────────────────────────────────────
    PERFORM public.fn_community_comment_save(v_comment, v_post, 'com texto', '{}', ARRAY[v_other]);
    PERFORM pg_temp.check('editar não troca a foto', public.fn_community_comments(v_post)->1->'photos' = jsonb_build_array(v_photo));
    PERFORM public.fn_community_comment_save(v_comment, v_post, '', '{}');
    PERFORM pg_temp.check('com foto, pode ficar sem texto', public.fn_community_comments(v_post)->1->>'body' = '');
    PERFORM pg_temp.fails('sem foto, não pode', '22023', format($q$SELECT public.fn_community_comment_save(%s, %s, '', '{}')$q$,
        public.fn_community_comments(v_post)->0->>'id', v_post));

    -- ── Quem vê a foto ──────────────────────────────────────────────────────
    PERFORM pg_temp.login(v_caio);
    PERFORM pg_temp.check('quem vê o comentário vê a foto', public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.check('foto não comentada', NOT public.fn_community_photo_can_view(v_other));
    PERFORM pg_temp.check('denúncia sem texto', public.fn_community_report(NULL, v_comment, NULL, 'OTHER', NULL));
    PERFORM pg_temp.check('cópia da denúncia sem texto', EXISTS (SELECT 1 FROM public.content_reports WHERE community_comment_id = v_comment AND content = '(só fotos)'));
    INSERT INTO public.community_blocks (blocker_id, blocked_id) VALUES (v_bia, v_caio);
    PERFORM pg_temp.check('bloqueado não vê', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.login(NULL);
    PERFORM pg_temp.check('sem login não vê', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_comment_delete(v_comment);
    PERFORM pg_temp.check('excluído não mostra a foto', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.check('marca quando foi excluído', (SELECT deleted_at FROM public.community_comments WHERE id = v_comment) IS NOT NULL);

    -- ── Limpeza diária ──────────────────────────────────────────────────────
    FOR v_case, v_deleted, v_days, v_reported, v_expected IN VALUES
        ('ativo', NULL, NULL::int, NULL, false),
        ('comentário excluído há 29 dias', 'COMMENT', 29, NULL, false),
        ('comentário excluído há 31 dias', 'COMMENT', 31, NULL, true),
        ('comentário excluído e denunciado', 'COMMENT', 31, 'COMMENT', false),
        ('publicação excluída há 29 dias', 'POST', 29, NULL, false),
        ('publicação excluída há 31 dias', 'POST', 31, NULL, true),
        ('publicação excluída e denunciada', 'POST', 31, 'POST', false),
        ('publicação excluída, comentário denunciado', 'POST', 31, 'COMMENT', false)
    LOOP
        v_photo := pg_temp.photo(v_bia);
        INSERT INTO public.community_posts (client_uuid, author_id, audience) VALUES (gen_random_uuid(), v_ana, 'ALL') RETURNING id INTO v_id;
        INSERT INTO public.community_comments (post_id, author_id, body, photos) VALUES (v_id, v_bia, '', ARRAY[v_photo]) RETURNING id INTO v_comment;
        IF v_deleted = 'COMMENT' THEN
            UPDATE public.community_comments SET is_deleted = true WHERE id = v_comment;
            UPDATE public.community_comments SET deleted_at = deleted_at - make_interval(days => v_days) WHERE id = v_comment;
        ELSIF v_deleted = 'POST' THEN
            UPDATE public.community_posts SET is_deleted = true WHERE id = v_id;
            UPDATE public.community_posts SET deleted_at = deleted_at - make_interval(days => v_days) WHERE id = v_id;
        END IF;
        IF v_reported IS NOT NULL THEN
            INSERT INTO public.content_reports (source, reporter_id, author_id, community_post_id, community_comment_id, content, reason)
            VALUES (v_reported, v_caio, v_bia, v_id, CASE WHEN v_reported = 'COMMENT' THEN v_comment END, 'teste', 'OTHER');
        END IF;
        PERFORM pg_temp.check('limpeza: ' || v_case,
            (public.fn_community_photos_to_purge(ARRAY[v_photo]) = ARRAY[v_photo]) = v_expected);
    END LOOP;
    PERFORM pg_temp.check('limpeza: enviada e nunca usada', public.fn_community_photos_to_purge(ARRAY[v_other]) = ARRAY[v_other]);

    -- ── Permissões ──────────────────────────────────────────────────────────
    PERFORM pg_temp.check('uma só versão de salvar', (SELECT count(*) FROM pg_proc WHERE proname = 'fn_community_comment_save') = 1);
    PERFORM pg_temp.check('só quem está logado comenta',
        has_function_privilege('authenticated', 'public.fn_community_comment_save(bigint, bigint, text, bigint[], text[])', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.fn_community_comment_save(bigint, bigint, text, bigint[], text[])', 'EXECUTE'));
    PERFORM pg_temp.check('o Worker consegue perguntar', has_function_privilege('anon', 'public.fn_community_photos_to_purge(text[])', 'EXECUTE'));
END $$;

ROLLBACK;
