-- Teste da 20261316. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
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

-- Avisos de reação que a pessoa recebeu nesta publicação.
CREATE FUNCTION pg_temp.notices(p_to bigint, p_post_id bigint) RETURNS bigint LANGUAGE sql AS $$
    SELECT count(*) FROM public.users_notifications
     WHERE type = 'community_reaction' AND user_id_to = p_to AND table_id = p_post_id
$$;

DO $$
DECLARE
    v_ids bigint[]; v_ana bigint; v_bia bigint; v_caio bigint; v_post bigint; v_profile bigint; v_id bigint;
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

    PERFORM pg_temp.login(v_ana);
    PERFORM public.fn_community_react(v_post, 'CLAP');
    PERFORM pg_temp.check('reagir à própria publicação não avisa', pg_temp.notices(v_ana, v_post) = 0);

    PERFORM pg_temp.login(v_bia);
    PERFORM public.fn_community_react(v_post, 'CLAP');
    PERFORM pg_temp.check('reação avisa o autor', pg_temp.notices(v_ana, v_post) = 1);
    PERFORM pg_temp.check('aviso sem WhatsApp e sem trecho do texto', EXISTS (SELECT 1 FROM public.users_notifications
        WHERE type = 'community_reaction' AND table_id = v_post AND user_id_from = v_bia AND title = 'Nova reação'
          AND body LIKE '% reagiu à sua publicação.' AND body NOT LIKE '%segredo%' AND user_to_whatsapp IS NULL AND NOT is_read));
    PERFORM public.fn_community_react(v_post, 'LOVE');
    PERFORM pg_temp.check('trocar a reação não avisa de novo', pg_temp.notices(v_ana, v_post) = 1);
    PERFORM pg_temp.check('reação trocada', public.fn_community_post_get(v_post)->>'my_reaction' = 'LOVE');

    PERFORM pg_temp.login(v_caio);
    PERFORM public.fn_community_react(v_post, 'IDEA');
    PERFORM pg_temp.check('um aviso por pessoa', pg_temp.notices(v_ana, v_post) = 2);
    PERFORM public.fn_community_react(v_post, NULL);
    PERFORM pg_temp.check('tirar a reação apaga só o próprio aviso', pg_temp.notices(v_ana, v_post) = 1
        AND EXISTS (SELECT 1 FROM public.users_notifications
                     WHERE type = 'community_reaction' AND table_id = v_post AND user_id_from = v_bia));
    PERFORM public.fn_community_react(v_post, NULL);
    PERFORM pg_temp.check('tirar sem ter reagido não muda nada', pg_temp.notices(v_ana, v_post) = 1);

    -- Administrador ainda vê a publicação de quem o bloqueou, e pode reagir: o autor não é avisado.
    UPDATE public.users SET is_admin_super = true WHERE id = v_caio;
    INSERT INTO public.community_blocks (blocker_id, blocked_id) VALUES (v_ana, v_caio);
    PERFORM public.fn_community_react(v_post, 'CLAP');
    PERFORM pg_temp.check('bloqueado não avisa', pg_temp.notices(v_ana, v_post) = 1);
END $$;

ROLLBACK;
