-- Teste da 20261320. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 2 usuários ativos, sem visita em andamento. O perfil deles muda só durante o teste.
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

DO $$
DECLARE
    v_ids bigint[]; v_ana bigint; v_bia bigint; v_post bigint; v_profile bigint; v_id bigint; v_state text;
BEGIN
    SELECT array_agg(id) INTO v_ids FROM (
        SELECT u.id FROM public.users u
         WHERE u.status_id = 2 AND u.uuid IS NOT NULL
           AND NOT COALESCE(u.is_ov_in_progress, false) AND COALESCE(u.ov_id_in_progress, 0) = 0
           AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1
         ORDER BY u.id LIMIT 2) s;
    IF COALESCE(cardinality(v_ids), 0) < 2 THEN
        RAISE EXCEPTION 'TESTE incompleto: precisa de 2 usuários ativos sem visita.';
    END IF;
    v_ana := v_ids[1]; v_bia := v_ids[2];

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

    PERFORM pg_temp.login(v_ana);
    BEGIN
        PERFORM public.fn_community_react(v_post, 'CLAP');
        v_state := 'sucesso';
    EXCEPTION WHEN OTHERS THEN v_state := SQLSTATE;
    END;
    PERFORM pg_temp.check('autor não reage à própria publicação', v_state = '42501');
    PERFORM pg_temp.check('nada foi gravado', NOT EXISTS (SELECT 1 FROM public.community_reactions WHERE post_id = v_post));
    PERFORM public.fn_community_comment_save(NULL, v_post, 'obrigada!', '{}'::bigint[], '{}'::text[]);
    PERFORM pg_temp.check('autor comenta na própria publicação', EXISTS (SELECT 1 FROM public.community_comments
        WHERE post_id = v_post AND author_id = v_ana));

    -- Reação própria de antes desta migration pode ser tirada.
    INSERT INTO public.community_reactions (post_id, user_id, reaction) VALUES (v_post, v_ana, 'LOVE');
    PERFORM public.fn_community_react(v_post, NULL);
    PERFORM pg_temp.check('autor tira a reação antiga', NOT EXISTS (SELECT 1 FROM public.community_reactions WHERE post_id = v_post));

    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_react(v_post, 'CLAP');
    PERFORM pg_temp.check('outra pessoa reage', public.fn_community_post_get(v_post)->>'my_reaction' = 'CLAP');
END $$;

ROLLBACK;
