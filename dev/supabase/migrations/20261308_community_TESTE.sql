-- Teste da 20261308. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 5 usuários ativos, sem visita em andamento. Empresa, equipe e perfil deles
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

-- A publicação abre para a pessoa? (volta a ficar sem login)
CREATE FUNCTION pg_temp.opens(p_user_id bigint, p_post_id bigint) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v_post jsonb;
BEGIN
    PERFORM pg_temp.login(p_user_id);
    v_post := public.fn_community_post_get(p_post_id);
    PERFORM pg_temp.login(NULL);
    RETURN v_post IS NOT NULL;
END $$;

-- Publica como a pessoa e devolve o id.
CREATE FUNCTION pg_temp.post(p_user_id bigint, p_audience text, p_body text, p_photos text[] DEFAULT '{}',
                             p_praised bigint DEFAULT NULL, p_mentions bigint[] DEFAULT '{}') RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
    PERFORM pg_temp.login(p_user_id);
    v_id := public.fn_community_post_create(gen_random_uuid(), CASE WHEN p_praised IS NULL THEN 'POST' ELSE 'PRAISE' END,
                                            p_audience, p_body, p_photos, p_praised, p_mentions);
    PERFORM pg_temp.login(NULL);
    RETURN v_id;
END $$;

CREATE FUNCTION pg_temp.notices(p_since bigint, p_type text, p_to bigint DEFAULT NULL) RETURNS bigint LANGUAGE sql AS $$
    SELECT count(*) FROM public.users_notifications
     WHERE id > p_since AND type = p_type AND (p_to IS NULL OR user_id_to = p_to)
$$;

DO $$
DECLARE
    v_ids bigint[];
    v_ana bigint; v_bia bigint; v_caio bigint; v_dora bigint; v_edu bigint;  -- dora é de outra empresa; edu é administrador
    v_c1 bigint; v_c2 bigint; v_t1 bigint; v_t2 bigint; v_t3 bigint; v_dep bigint; v_profile bigint;
    v_all bigint; v_company bigint; v_team bigint; v_dora_post bigint; v_photo_post bigint; v_post bigint;
    v_comment bigint; v_other bigint; v_n bigint; v_uuid uuid := gen_random_uuid(); v_photo text; v_json jsonb; i int;
BEGIN
    PERFORM pg_temp.login(NULL);

    -- ── Preparação ──────────────────────────────────────────────────────────
    SELECT array_agg(id) INTO v_ids FROM (
        SELECT u.id FROM public.users u
         WHERE u.status_id = 2 AND u.uuid IS NOT NULL
           AND NOT COALESCE(u.is_ov_in_progress, false) AND COALESCE(u.ov_id_in_progress, 0) = 0
           AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1
         ORDER BY u.id LIMIT 5) s;
    SELECT min(id) INTO v_dep FROM public.cfg_departments;
    IF COALESCE(cardinality(v_ids), 0) < 5 OR v_dep IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: precisa de 5 usuários ativos sem visita (achou %) e 1 departamento.', COALESCE(cardinality(v_ids), 0);
    END IF;
    v_ana := v_ids[1]; v_bia := v_ids[2]; v_caio := v_ids[3]; v_dora := v_ids[4]; v_edu := v_ids[5];

    INSERT INTO public.cfg_companies (description) VALUES ('Teste 1') RETURNING id INTO v_c1;
    INSERT INTO public.cfg_companies (description) VALUES ('Teste 2') RETURNING id INTO v_c2;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id) VALUES ('T1', 'T1', v_dep, v_c1) RETURNING id INTO v_t1;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id) VALUES ('T2', 'T2', v_dep, v_c1) RETURNING id INTO v_t2;
    INSERT INTO public.cfg_teams (code, description, department_id, company_id) VALUES ('T3', 'T3', v_dep, v_c2) RETURNING id INTO v_t3;
    INSERT INTO public.cfg_profiles (description, company_id) VALUES ('Teste', v_c1) RETURNING id INTO v_profile;
    IF (SELECT r.is_visible_to_admin FROM public.cfg_routes r WHERE r.route_key = 'community') IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'FALHOU: o administrador da empresa poderia liberar a Comunidade.';
    END IF;
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view)
    SELECT v_profile, r.id, true FROM public.cfg_routes r WHERE r.route_key = 'community';
    PERFORM pg_temp.check('rota community criada', FOUND);

    UPDATE public.users u
       SET profile_id = v_profile, company_job_id = NULL, is_admin_super = false, is_admin = (u.id = v_edu),
           company_id = CASE WHEN u.id = v_dora THEN v_c2 ELSE v_c1 END,
           team_id = CASE WHEN u.id IN (v_ana, v_bia) THEN v_t1 WHEN u.id = v_dora THEN v_t3 ELSE v_t2 END
     WHERE u.id = ANY (v_ids);

    -- ── Regras de uso ───────────────────────────────────────────────────────
    PERFORM pg_temp.login(v_ana);
    PERFORM pg_temp.check('ainda sem aceite', NOT public.fn_community_rules_status());
    PERFORM pg_temp.check('lê sem aceite', public.fn_community_feed('all', NULL, NULL) ? 'posts');
    PERFORM pg_temp.fails('publicar sem aceite', '42501',
        $q$SELECT public.fn_community_post_create(gen_random_uuid(), 'POST', 'ALL', 'oi', '{}', NULL, '{}')$q$);
    FOR i IN 1..5 LOOP
        PERFORM pg_temp.login(v_ids[i]);
        PERFORM public.fn_community_rules_accept();
        PERFORM public.fn_community_rules_accept();
        PERFORM pg_temp.check('aceite gravado', public.fn_community_rules_status());
    END LOOP;

    -- ── Quem vê ─────────────────────────────────────────────────────────────
    v_all := pg_temp.post(v_ana, 'ALL', 'para todos');
    v_company := pg_temp.post(v_ana, 'COMPANY', 'para a empresa');
    v_team := pg_temp.post(v_ana, 'TEAM', 'para a equipe');
    v_dora_post := pg_temp.post(v_dora, 'COMPANY', 'da empresa 2');
    PERFORM pg_temp.check('ALL: outra empresa vê', pg_temp.sees(v_dora, v_all));
    PERFORM pg_temp.check('COMPANY: colega vê', pg_temp.sees(v_caio, v_company));
    PERFORM pg_temp.check('COMPANY: outra empresa não vê', NOT pg_temp.sees(v_dora, v_company));
    PERFORM pg_temp.check('TEAM: mesma equipe vê', pg_temp.sees(v_bia, v_team));
    PERFORM pg_temp.check('TEAM: outra equipe não vê', NOT pg_temp.sees(v_caio, v_team));
    PERFORM pg_temp.check('autor vê', pg_temp.sees(v_ana, v_team));
    PERFORM pg_temp.check('administrador vê a equipe da empresa', pg_temp.sees(v_edu, v_team));
    PERFORM pg_temp.check('administrador não vê outra empresa', NOT pg_temp.sees(v_edu, v_dora_post));
    PERFORM pg_temp.check('filtro empresa', pg_temp.sees(v_caio, v_all, 'company') AND NOT pg_temp.sees(v_dora, v_all, 'company'));
    PERFORM pg_temp.check('filtro equipe', pg_temp.sees(v_bia, v_all, 'team') AND NOT pg_temp.sees(v_caio, v_all, 'team'));
    PERFORM pg_temp.login(v_dora);
    PERFORM pg_temp.check('abrir o que não vê devolve null', public.fn_community_post_get(v_company) IS NULL);
    PERFORM pg_temp.fails('comentários do que não vê', '42501', format('SELECT public.fn_community_comments(%s)', v_company));
    PERFORM pg_temp.fails('reagir ao que não vê', '42501', format($q$SELECT public.fn_community_react(%s, 'CLAP')$q$, v_company));
    PERFORM pg_temp.fails('comentar o que não vê', '42501', format($q$SELECT public.fn_community_comment_save(NULL, %s, 'oi', '{}')$q$, v_company));
    PERFORM pg_temp.fails('denunciar o que não vê', '42501', format($q$SELECT public.fn_community_report(%s, NULL, NULL, 'OTHER', NULL)$q$, v_company));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET team_id = v_t2 WHERE id = v_bia;
    PERFORM pg_temp.check('mudou de equipe: deixa de ver', NOT pg_temp.sees(v_bia, v_team));
    UPDATE public.users SET team_id = v_t1 WHERE id = v_bia;

    -- ── Acesso ──────────────────────────────────────────────────────────────
    PERFORM pg_temp.fails('sem login', '42501', $q$SELECT public.fn_community_feed('all', NULL, NULL)$q$);
    UPDATE public.users SET profile_id = NULL WHERE id = v_dora;
    PERFORM pg_temp.login(v_dora);
    PERFORM pg_temp.fails('sem permissão', '42501', $q$SELECT public.fn_community_feed('all', NULL, NULL)$q$);
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET is_admin_super = true WHERE id = v_dora;
    PERFORM pg_temp.check('super entra sem permissão e vê tudo', pg_temp.sees(v_dora, v_team));
    UPDATE public.users SET is_admin_super = false, profile_id = v_profile, status_id = 3 WHERE id = v_dora;
    PERFORM pg_temp.login(v_dora);
    PERFORM pg_temp.fails('inativo', '42501', $q$SELECT public.fn_community_feed('all', NULL, NULL)$q$);
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET status_id = 2 WHERE id = v_dora;

    -- ── Validação ───────────────────────────────────────────────────────────
    PERFORM pg_temp.fails('vazia', '22023', format($q$SELECT pg_temp.post(%s, 'ALL', '  ')$q$, v_ana));
    PERFORM pg_temp.fails('3.001 caracteres', '22023', format($q$SELECT pg_temp.post(%s, 'ALL', repeat('a', 3001))$q$, v_ana));
    PERFORM pg_temp.fails('público inválido', '22023', format($q$SELECT pg_temp.post(%s, 'X', 'oi')$q$, v_ana));
    PERFORM pg_temp.fails('público nulo', '22023', format($q$SELECT pg_temp.post(%s, NULL, 'oi')$q$, v_ana));
    PERFORM pg_temp.fails('5 fotos', '22023', format(
        $q$SELECT pg_temp.post(%1$s, 'ALL', '', ARRAY(SELECT 'community/%1$s/' || gen_random_uuid() || '.webp' FROM generate_series(1, 5)))$q$, v_ana));
    PERFORM pg_temp.fails('foto de outra pessoa', '22023', format(
        $q$SELECT pg_temp.post(%s, 'ALL', '', ARRAY['community/%s/' || gen_random_uuid() || '.webp'])$q$, v_ana, v_bia));
    PERFORM pg_temp.fails('foto nula', '22023', format($q$SELECT pg_temp.post(%s, 'ALL', 'oi', ARRAY[NULL::text])$q$, v_ana));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET team_id = NULL WHERE id = v_bia;
    PERFORM pg_temp.fails('sem equipe', '22023', format($q$SELECT pg_temp.post(%s, 'TEAM', 'oi')$q$, v_bia));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET company_id = NULL WHERE id = v_bia;
    PERFORM pg_temp.fails('sem empresa', '22023', format($q$SELECT pg_temp.post(%s, 'COMPANY', 'oi')$q$, v_bia));
    PERFORM pg_temp.login(NULL);
    UPDATE public.users SET team_id = v_t1, company_id = v_c1 WHERE id = v_bia;

    PERFORM pg_temp.login(v_ana);
    v_post := public.fn_community_post_create(v_uuid, 'POST', 'ALL', 'uma vez', '{}', NULL, '{}');
    PERFORM pg_temp.check('repetir o envio devolve a mesma',
        public.fn_community_post_create(v_uuid, 'POST', 'ALL', 'uma vez', '{}', NULL, '{}') = v_post);
    PERFORM pg_temp.check('e cria uma só', (SELECT count(*) = 1 FROM public.community_posts WHERE client_uuid = v_uuid));

    -- ── Fotos ───────────────────────────────────────────────────────────────
    v_photo := 'community/' || v_ana || '/' || gen_random_uuid() || '.webp';
    v_photo_post := pg_temp.post(v_ana, 'COMPANY', '', ARRAY[v_photo]);
    PERFORM pg_temp.login(v_caio);
    PERFORM pg_temp.check('foto: quem vê recebe', public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.login(v_dora);
    PERFORM pg_temp.check('foto: outra empresa não recebe', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.login(NULL);
    PERFORM pg_temp.check('foto: sem login não recebe', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.fails('foto já usada em outra publicação', '22023',
        format('SELECT pg_temp.post(%s, %L, %L, ARRAY[%L])', v_ana, 'ALL', 'oi', v_photo));
    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_post_delete(v_photo_post);
    PERFORM pg_temp.check('foto: excluída não abre nem para o autor', NOT public.fn_community_photo_can_view(v_photo));

    -- ── Reações ─────────────────────────────────────────────────────────────
    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_react(v_all, 'CLAP');
    PERFORM public.fn_community_react(v_all, 'IDEA');
    v_json := public.fn_community_post_get(v_all);
    PERFORM pg_temp.check('reação trocada', v_json->'reactions' = '{"CLAP":0,"LOVE":0,"IDEA":1}' AND v_json->>'my_reaction' = 'IDEA');
    PERFORM public.fn_community_react(v_all, NULL);
    PERFORM pg_temp.check('reação removida', public.fn_community_post_get(v_all)->'reactions'->>'IDEA' = '0');
    PERFORM pg_temp.fails('reação inválida', '22023', format($q$SELECT public.fn_community_react(%s, 'X')$q$, v_all));

    -- ── Menções, elogio e avisos ────────────────────────────────────────────
    PERFORM pg_temp.login(NULL);
    SELECT COALESCE(max(id), 0) INTO v_n FROM public.users_notifications;
    v_post := pg_temp.post(v_ana, 'COMPANY', 'segredo-do-texto', '{}', NULL, ARRAY[v_bia, v_dora, v_ana, v_bia]);
    PERFORM pg_temp.check('menção avisa uma vez', pg_temp.notices(v_n, 'community_mention', v_bia) = 1);
    PERFORM pg_temp.check('só quem pode ver, nunca a si', pg_temp.notices(v_n, 'community_mention') = 1);
    PERFORM pg_temp.check('aviso leva à publicação', EXISTS (SELECT 1 FROM public.users_notifications
        WHERE id > v_n AND type = 'community_mention' AND table_id = v_post AND user_id_from = v_ana));
    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_post_update(v_post, 'segredo-do-texto 2', ARRAY[v_bia, v_caio]);
    PERFORM pg_temp.check('editar só avisa menção nova',
        pg_temp.notices(v_n, 'community_mention', v_bia) = 1 AND pg_temp.notices(v_n, 'community_mention', v_caio) = 1);
    PERFORM pg_temp.check('marca editada', public.fn_community_post_get(v_post)->>'edited_at' IS NOT NULL);
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.fails('editar a dos outros', '42501', format($q$SELECT public.fn_community_post_update(%s, 'x', '{}')$q$, v_post));

    v_comment := public.fn_community_comment_save(NULL, v_post, 'segredo-do-texto 3', ARRAY[v_caio]);
    PERFORM pg_temp.check('comentário avisa o autor', pg_temp.notices(v_n, 'community_comment', v_ana) = 1);
    PERFORM public.fn_community_comment_save(NULL, v_post, 'oi @ana', ARRAY[v_ana]);
    PERFORM pg_temp.check('menção vence comentário',
        pg_temp.notices(v_n, 'community_comment', v_ana) = 1 AND pg_temp.notices(v_n, 'community_mention', v_ana) = 1);
    PERFORM public.fn_community_comment_save(v_comment, v_post, 'editado', '{}');
    v_json := public.fn_community_comments(v_post);
    PERFORM pg_temp.check('comentários em ordem', jsonb_array_length(v_json) = 2 AND v_json->0->>'body' = 'editado');
    PERFORM pg_temp.fails('comentário vazio', '22023', format($q$SELECT public.fn_community_comment_save(NULL, %s, ' ', '{}')$q$, v_post));
    PERFORM pg_temp.fails('comentário longo', '22023', format($q$SELECT public.fn_community_comment_save(NULL, %s, repeat('a', 1001), '{}')$q$, v_post));
    PERFORM pg_temp.login(v_caio);
    PERFORM pg_temp.fails('editar comentário alheio', '42501', format($q$SELECT public.fn_community_comment_save(%s, %s, 'x', '{}')$q$, v_comment, v_post));
    PERFORM pg_temp.fails('excluir comentário alheio', '42501', format('SELECT public.fn_community_comment_delete(%s)', v_comment));
    PERFORM pg_temp.login(v_edu);
    PERFORM public.fn_community_comment_delete(v_comment);
    PERFORM pg_temp.check('administrador remove comentário', jsonb_array_length(public.fn_community_comments(v_post)) = 1
        AND public.fn_community_post_get(v_post)->>'comments_count' = '1');

    v_other := pg_temp.post(v_ana, 'COMPANY', 'parabéns', '{}', v_caio, ARRAY[v_caio]);
    PERFORM pg_temp.check('elogio avisa uma vez', pg_temp.notices(v_n, 'community_praise', v_caio) = 1
        AND pg_temp.notices(v_n, 'community_mention', v_caio) = 2); -- as duas são das publicações acima
    PERFORM pg_temp.fails('elogio a si mesmo', '22023', format($q$SELECT pg_temp.post(%1$s, 'ALL', 'eu', '{}', %1$s)$q$, v_ana));
    PERFORM pg_temp.fails('elogio a quem não vê', '22023', format($q$SELECT pg_temp.post(%s, 'COMPANY', 'x', '{}', %s)$q$, v_ana, v_dora));
    PERFORM pg_temp.check('sem WhatsApp e sem trecho do texto', NOT EXISTS (SELECT 1 FROM public.users_notifications
        WHERE id > v_n AND type LIKE 'community_%' AND (user_to_whatsapp IS NOT NULL OR body LIKE '%segredo%' OR title LIKE '%segredo%')));

    PERFORM pg_temp.login(v_ana);
    v_json := public.fn_community_people('', 'COMPANY', NULL);
    PERFORM pg_temp.check('busca só a empresa, sem mim', jsonb_array_length(v_json) = 3
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_json) x WHERE (x->>'id')::bigint IN (v_ana, v_dora)));
    PERFORM pg_temp.check('busca por publicação da equipe', EXISTS (SELECT 1 FROM jsonb_array_elements(
        public.fn_community_people('', NULL, v_team)) x WHERE (x->>'id')::bigint = v_bia));
    PERFORM pg_temp.check('busca não aceita curinga', jsonb_array_length(public.fn_community_people('%', 'ALL', NULL)) = 0);

    -- ── Fixar e remover ─────────────────────────────────────────────────────
    PERFORM pg_temp.fails('comum não fixa', '42501', format('SELECT public.fn_community_post_pin(%s, true)', v_company));
    PERFORM pg_temp.login(v_edu);
    PERFORM public.fn_community_post_pin(v_company, true);
    v_json := public.fn_community_feed('all', NULL, NULL);
    PERFORM pg_temp.check('fixada no topo, sem repetir', v_json->'pinned'->0->>'id' = v_company::text
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_json->'posts') x WHERE x->>'id' = v_company::text));
    PERFORM pg_temp.check('página seguinte sem fixadas', public.fn_community_feed('all', NULL, v_company)->'pinned' = '[]');
    PERFORM pg_temp.check('perfil mostra a fixada na ordem', EXISTS (SELECT 1 FROM jsonb_array_elements(
        public.fn_community_feed('all', v_ana, NULL)->'posts') x WHERE x->>'id' = v_company::text));
    PERFORM pg_temp.fails('administrador não fixa ALL', '42501', format('SELECT public.fn_community_post_pin(%s, true)', v_all));
    PERFORM pg_temp.fails('administrador não remove de outra empresa', '42501', format('SELECT public.fn_community_post_delete(%s)', v_dora_post));
    PERFORM public.fn_community_post_delete(v_other);
    PERFORM pg_temp.check('administrador remove da empresa', public.fn_community_post_get(v_other) IS NULL);
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.fails('comum não remove a dos outros', '42501', format('SELECT public.fn_community_post_delete(%s)', v_all));

    -- ── Paginação ───────────────────────────────────────────────────────────
    FOR i IN 1..21 LOOP v_other := pg_temp.post(v_caio, 'COMPANY', 'p' || i); END LOOP;
    PERFORM pg_temp.login(v_caio);
    v_json := public.fn_community_feed('all', v_caio, NULL)->'posts';
    PERFORM pg_temp.check('página de 20, mais nova primeiro', jsonb_array_length(v_json) = 20 AND v_json->0->>'body' = 'p21');
    v_json := public.fn_community_feed('all', v_caio, (v_json->19->>'id')::bigint)->'posts';
    PERFORM pg_temp.check('segunda página', jsonb_array_length(v_json) = 1 AND v_json->0->>'body' = 'p1');

    -- ── Perfil ──────────────────────────────────────────────────────────────
    INSERT INTO public.leader_score_badges (leader_id, badge_code, badge_name, score_year, score_month) VALUES (v_ana, 'TOP_1', '1º Lugar', 2026, 12);
    v_json := public.fn_community_profile(v_ana);
    PERFORM pg_temp.check('perfil da mesma empresa', v_json->'person'->>'id' = v_ana::text
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_json->'badges') x WHERE x->>'name' = '1º Lugar' AND x->>'year' = '2026'));
    PERFORM pg_temp.check('perfil de outra empresa sem nada visível', public.fn_community_profile(v_dora) IS NULL);
    PERFORM pg_temp.login(v_dora);
    PERFORM pg_temp.check('perfil de quem publicou para todos', public.fn_community_profile(v_ana) IS NOT NULL);

    -- ── Denúncias ───────────────────────────────────────────────────────────
    PERFORM pg_temp.login(v_bia);
    SELECT COALESCE(max(id), 0) INTO v_n FROM public.users_notifications;
    PERFORM pg_temp.check('denuncia publicação', public.fn_community_report(v_all, NULL, NULL, 'OFFENSIVE', ' '));
    PERFORM pg_temp.check('repetida devolve false', NOT public.fn_community_report(v_all, NULL, NULL, 'OTHER', NULL));
    PERFORM pg_temp.check('cópia do conteúdo', EXISTS (SELECT 1 FROM public.content_reports
        WHERE source = 'POST' AND community_post_id = v_all AND author_id = v_ana AND reporter_id = v_bia AND content = 'para todos'));
    PERFORM pg_temp.check('avisa o administrador da empresa do autor', pg_temp.notices(v_n, 'community_report', v_edu) = 1);
    PERFORM pg_temp.check('não avisa autor nem quem denunciou',
        pg_temp.notices(v_n, 'community_report', v_ana) = 0 AND pg_temp.notices(v_n, 'community_report', v_bia) = 0);
    PERFORM pg_temp.check('aviso não revela quem denunciou', NOT EXISTS (SELECT 1 FROM public.users_notifications
        WHERE id > v_n AND type = 'community_report' AND (user_id_from IS NOT NULL OR user_from_name_short IS NOT NULL)));
    PERFORM pg_temp.check('denuncia pessoa', public.fn_community_report(NULL, NULL, v_ana, 'OTHER', NULL));
    PERFORM pg_temp.check('pessoa repetida', NOT public.fn_community_report(NULL, NULL, v_ana, 'OTHER', NULL));
    PERFORM pg_temp.fails('dois alvos', '22023', format($q$SELECT public.fn_community_report(%s, NULL, %s, 'OTHER', NULL)$q$, v_all, v_ana));
    PERFORM pg_temp.fails('nenhum alvo', '22023', $q$SELECT public.fn_community_report(NULL, NULL, NULL, 'OTHER', NULL)$q$);
    PERFORM pg_temp.fails('motivo inválido', '22023', format($q$SELECT public.fn_community_report(%s, NULL, NULL, 'X', NULL)$q$, v_company));
    PERFORM pg_temp.login(v_ana);
    PERFORM pg_temp.fails('denunciar a própria', '22023', format($q$SELECT public.fn_community_report(%s, NULL, NULL, 'OTHER', NULL)$q$, v_all));
    v_comment := public.fn_community_comment_save(NULL, v_all, 'comentário da ana', '{}');
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('denuncia comentário', public.fn_community_report(NULL, v_comment, NULL, 'OTHER', 'motivo'));

    -- ── Bloqueio ────────────────────────────────────────────────────────────
    PERFORM pg_temp.fails('bloquear a si mesmo', '22023', format('SELECT public.fn_community_block(%s, true)', v_bia));
    v_photo := 'community/' || v_ana || '/' || gen_random_uuid() || '.webp';
    v_photo_post := pg_temp.post(v_ana, 'ALL', 'com foto', ARRAY[v_photo]);
    v_other := pg_temp.post(v_bia, 'ALL', 'da bia');
    PERFORM pg_temp.check('antes do bloqueio, os dois se veem', pg_temp.sees(v_bia, v_photo_post) AND pg_temp.sees(v_ana, v_other));
    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_block(v_ana, true);
    PERFORM public.fn_community_block(v_ana, true);
    PERFORM pg_temp.check('lista de bloqueados', public.fn_community_blocked()->0->>'id' = v_ana::text);
    PERFORM pg_temp.check('bloqueio esconde a foto', NOT public.fn_community_photo_can_view(v_photo));
    PERFORM pg_temp.check('bloqueio esconde o perfil', public.fn_community_profile(v_ana) IS NULL);
    PERFORM pg_temp.check('bloqueio tira da busca', NOT EXISTS (SELECT 1 FROM jsonb_array_elements(
        public.fn_community_people('', 'ALL', NULL)) x WHERE x->>'id' = v_ana::text));
    PERFORM pg_temp.check('quem bloqueou não vê', NOT pg_temp.sees(v_bia, v_photo_post) AND NOT pg_temp.opens(v_bia, v_photo_post));
    PERFORM pg_temp.check('quem foi bloqueado não vê', NOT pg_temp.sees(v_ana, v_other) AND NOT pg_temp.opens(v_ana, v_other));
    PERFORM pg_temp.login(v_ana);
    PERFORM pg_temp.check('bloqueado não sabe pela lista', public.fn_community_blocked() = '[]');
    PERFORM pg_temp.login(NULL);
    SELECT COALESCE(max(id), 0) INTO v_n FROM public.users_notifications;
    v_post := pg_temp.post(v_caio, 'ALL', 'do caio');
    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_comment_save(NULL, v_post, 'oi @bia', ARRAY[v_bia]);
    PERFORM pg_temp.check('bloqueado não menciona', pg_temp.notices(v_n, 'community_mention', v_bia) = 0);
    PERFORM pg_temp.fails('bloqueado não elogia', '22023', format($q$SELECT pg_temp.post(%s, 'ALL', 'x', '{}', %s)$q$, v_ana, v_bia));
    PERFORM pg_temp.login(v_bia);
    PERFORM pg_temp.check('comentário de bloqueado some', public.fn_community_comments(v_post) = '[]'
        AND public.fn_community_post_get(v_post)->>'comments_count' = '0');
    PERFORM public.fn_community_block(v_ana, false);
    PERFORM pg_temp.check('desbloquear desfaz', pg_temp.sees(v_bia, v_photo_post) AND pg_temp.sees(v_ana, v_other));
    PERFORM pg_temp.login(v_edu);
    PERFORM public.fn_community_block(v_ana, true);
    PERFORM pg_temp.check('administrador que bloqueou ainda modera', pg_temp.opens(v_edu, v_team));
    PERFORM pg_temp.login(v_edu);
    PERFORM public.fn_community_post_delete(v_team);

    -- ── Tabelas fechadas ────────────────────────────────────────────────────
    PERFORM pg_temp.login(NULL);
    SELECT count(*) INTO v_n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'community\_%';
    PERFORM pg_temp.check('6 tabelas', v_n = 6);
    PERFORM pg_temp.check('app não alcança as tabelas', NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN (VALUES ('anon'), ('authenticated')) r(role)
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'community\_%'
           AND (NOT c.relrowsecurity OR has_table_privilege(r.role, c.oid, 'SELECT, INSERT, UPDATE, DELETE'))));
    PERFORM pg_temp.check('visitante não chama nada; funções internas fechadas', NOT EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%')
           AND (has_function_privilege('anon', p.oid, 'EXECUTE')
                OR has_function_privilege('authenticated', p.oid, 'EXECUTE') <> (p.proname LIKE 'fn\_%'))));
END $$;

ROLLBACK;
