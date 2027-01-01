-- Teste da 20261314. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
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

-- A publicação aparece no feed da pessoa? (volta a ficar sem login)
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
    v_c2 bigint; v_t2 bigint; v_group bigint;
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
    v_group := public.fn_community_group_save(NULL, ' Obras ', ARRAY[v_bia, v_edu, v_edu, v_ana]);
    v_json := public.fn_community_groups();
    PERFORM pg_temp.check('grupo criado, sem mim e sem repetir', jsonb_array_length(v_json) = 1 AND v_json->0->>'name' = 'Obras'
        AND jsonb_array_length(v_json->0->'people') = 2
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_json->0->'people') x WHERE (x->>'id')::bigint = v_ana));
    PERFORM pg_temp.check('só o administrador sempre vê',
        (SELECT array_agg((x->>'id')::bigint) FROM jsonb_array_elements(v_json->0->'people') x WHERE (x->>'always_sees')::boolean) = ARRAY[v_edu]);
    PERFORM pg_temp.fails('nome repetido', '22023', format('SELECT public.fn_community_group_save(NULL, %L, ARRAY[%s]::bigint[])', 'obras', v_bia));
    PERFORM pg_temp.fails('sem nome', '22023', format('SELECT public.fn_community_group_save(NULL, %L, ARRAY[%s]::bigint[])', ' ', v_bia));
    PERFORM pg_temp.fails('sem pessoas', '22023', format('SELECT public.fn_community_group_save(NULL, %L, ARRAY[%s]::bigint[])', 'Só eu', v_ana));

    -- O grupo é particular
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('quem está no grupo não o vê', public.fn_community_groups() = '[]');
    PERFORM pg_temp.fails('outra pessoa não edita', '42501', format('SELECT public.fn_community_group_save(%s, %L, ARRAY[%s]::bigint[])', v_group, 'Meu', v_caio));
    PERFORM public.fn_community_group_delete(v_group);
    PERFORM pg_temp.login(v_ana);
    PERFORM pg_temp.check('outra pessoa não exclui', jsonb_array_length(public.fn_community_groups()) = 1);

    -- Publicação para o grupo
    v_photo := 'community/' || v_ana || '/' || gen_random_uuid() || '.webp';
    v_post := public.fn_community_post_create(gen_random_uuid(), 'POST', 'GROUP', 'oi', ARRAY[v_photo], NULL, ARRAY[v_bia, v_caio], '{}', ARRAY[v_bia, v_ana]);
    PERFORM pg_temp.check('a lista não vai para o app', NOT (public.fn_community_post_get(v_post) ? 'visible_user_ids'));
    PERFORM pg_temp.check('menção só a quem vê', (SELECT array_agg(user_id) FROM public.community_mentions WHERE post_id = v_post) = ARRAY[v_bia]);
    PERFORM pg_temp.check('escolhida vê', pg_temp.sees(v_bia, v_post));
    PERFORM pg_temp.check('fora da lista não vê', NOT pg_temp.sees(v_caio, v_post));
    PERFORM pg_temp.check('autor vê', pg_temp.sees(v_ana, v_post));
    PERFORM pg_temp.check('administrador da empresa vê', pg_temp.sees(v_edu, v_post));
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('escolhida vê a foto', public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.login(v_caio);
    PERFORM pg_temp.check('fora da lista não abre', public.fn_community_post_get(v_post) IS NULL);
    PERFORM pg_temp.check('fora da lista não vê a foto', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.fails('fora da lista não comenta', '42501', format($q$SELECT public.fn_community_comment_save(NULL, %s, 'oi', '{}')$q$, v_post));

    -- Lista fixa: mudar ou excluir o grupo não muda o que já foi publicado
    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_group_save(v_group, 'Obras 2', ARRAY[v_caio]);
    v_json := public.fn_community_groups();
    PERFORM pg_temp.check('grupo mudou', v_json->0->>'name' = 'Obras 2' AND (v_json->0->'people'->0->>'id')::bigint = v_caio AND jsonb_array_length(v_json->0->'people') = 1);
    PERFORM pg_temp.check('quem entrou não vê o antigo', NOT pg_temp.sees(v_caio, v_post));
    PERFORM pg_temp.check('quem saiu continua vendo', pg_temp.sees(v_bia, v_post));
    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_group_delete(v_group);
    PERFORM pg_temp.check('grupo excluído', public.fn_community_groups() = '[]');
    PERFORM pg_temp.check('a publicação continua', pg_temp.sees(v_bia, v_post));

    -- Sugestões: só a lista
    PERFORM pg_temp.login(v_ana);
    v_json := public.fn_community_people('', 'GROUP', NULL, ARRAY[v_bia]);
    PERFORM pg_temp.check('sugere só a lista', jsonb_array_length(v_json) = 1 AND (v_json->0->>'id')::bigint = v_bia);
    PERFORM pg_temp.check('app antigo busca pessoas', public.fn_community_people(p_query => '', p_audience => 'ALL', p_post_id => NULL) IS NOT NULL);

    -- Recusas
    PERFORM pg_temp.fails('grupo sem ninguém', '22023', $q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'GROUP', 'oi', '{}', NULL, '{}')$q$);
    PERFORM pg_temp.fails('lista fora do público grupo', '22023',
        format($q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'ALL', 'oi', '{}', NULL, '{}', '{}', ARRAY[%s]::bigint[])$q$, v_bia));
    PERFORM pg_temp.fails('elogio a quem não vê', '22023',
        format($q$SELECT public.fn_community_post_create(gen_random_uuid(), 'PRAISE', 'GROUP', 'oi', '{}', %s, '{}', '{}', ARRAY[%s]::bigint[])$q$, v_caio, v_bia));

    -- Bloqueio vale também no grupo
    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_block(v_ana, true);
    PERFORM pg_temp.check('bloqueio esconde a publicação', NOT pg_temp.sees(v_bia, v_post));
    PERFORM pg_temp.login(v_ana);
    PERFORM pg_temp.fails('grupo só com bloqueio', '22023', format('SELECT public.fn_community_group_save(NULL, %L, ARRAY[%s]::bigint[])', 'X', v_bia));

    -- App antigo: sem as listas novas, continua publicando
    v_post := public.fn_community_post_create(p_client_uuid => gen_random_uuid(), p_kind => 'POST', p_audience => 'TEAM', p_body => 'oi',
                                              p_photos => '{}', p_praised_user_id => NULL, p_mention_ids => '{}');
    PERFORM pg_temp.check('app antigo publica', pg_temp.sees(v_edu, v_post) AND NOT pg_temp.sees(v_caio, v_post));

    PERFORM pg_temp.login(NULL);
    PERFORM pg_temp.fails('sem login', '42501', 'SELECT public.fn_community_groups()');
END $$;

-- O app logado chama as funções; o visitante não, e ninguém lê as tabelas direto.
SELECT pg_temp.check('permissões de ' || f,
           has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE'))
  FROM unnest(ARRAY['public.fn_community_groups()', 'public.fn_community_group_save(bigint, text, bigint[])',
                    'public.fn_community_group_delete(bigint)', 'public.fn_community_people(text, text, bigint, bigint[])',
                    'public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[], bigint[])']) AS f;
SELECT pg_temp.check('tabelas fechadas', NOT has_table_privilege('authenticated', 'public.community_groups', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.community_group_members', 'SELECT')
    AND NOT has_function_privilege('authenticated', 'public.fc_community_valid_people(bigint, bigint[])', 'EXECUTE'));

ROLLBACK;
