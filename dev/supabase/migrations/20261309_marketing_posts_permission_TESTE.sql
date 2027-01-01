-- Teste da 20261309. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 1 usuário ativo com login, perfil e empresa, e de um ativo de visita.
BEGIN;

DO $$
DECLARE
    v_me bigint; v_login uuid; v_profile bigint; v_company bigint; v_ova bigint; v_route bigint;
    v_id bigint; v_other bigint; v_count bigint; v_failed boolean;
BEGIN
    -- Sem login: o gatilho de users só deixa um super admin mudar is_admin_super.
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);

    SELECT u.id, u.uuid, u.profile_id, COALESCE(t.company_id, u.company_id) INTO v_me, v_login, v_profile, v_company
      FROM public.users u
      JOIN auth.users l ON l.id = u.uuid
      JOIN public.cfg_profiles p ON p.id = u.profile_id
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
     WHERE u.status_id = 2 AND COALESCE(t.company_id, u.company_id) IS NOT NULL
       AND (SELECT count(*) FROM public.users d WHERE d.uuid = u.uuid) = 1
     ORDER BY u.id LIMIT 1;
    SELECT max(id) INTO v_ova FROM public.orders_visits_assets;
    SELECT id INTO v_route FROM public.cfg_routes WHERE route_key = 'marketing_posts' AND is_available;
    IF v_me IS NULL OR v_ova IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: usuário com perfil e empresa = %, ativo de visita = %.', v_me, v_ova;
    END IF;
    IF v_route IS NULL THEN RAISE EXCEPTION 'TESTE falhou: rota marketing_posts não existe'; END IF;

    IF EXISTS (SELECT 1 FROM public.cfg_routes WHERE id = v_route AND is_visible_to_admin) THEN
        RAISE EXCEPTION 'TESTE falhou: administrador da empresa pode dar a permissão';
    END IF;

    UPDATE public.users SET is_admin_super = false WHERE id = v_me;
    DELETE FROM public.cfg_profiles_access WHERE profile_id = v_profile AND route_id = v_route;

    -- Divulgação de outra empresa (sem login, o gatilho deixa a empresa vazia; preenche em seguida)
    INSERT INTO public.marketing_posts (ova_id, channel) VALUES (v_ova, 'linkedin') RETURNING id INTO v_other;
    UPDATE public.marketing_posts SET company_id = -1 WHERE id = v_other;

    PERFORM set_config('request.jwt.claim.sub', v_login::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_login, 'role', 'authenticated')::text, true);

    -- Sem a permissão: não lê nem grava
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_count FROM public.marketing_posts;
    IF v_count <> 0 THEN RAISE EXCEPTION 'TESTE falhou: leu sem permissão'; END IF;
    v_failed := false;
    BEGIN
        INSERT INTO public.marketing_posts (ova_id, channel) VALUES (v_ova, 'linkedin');
    EXCEPTION WHEN insufficient_privilege THEN v_failed := true;
    END;
    IF NOT v_failed THEN RAISE EXCEPTION 'TESTE falhou: gravou sem permissão'; END IF;
    RESET ROLE;

    -- Com a permissão: cria (mesmo informando outra empresa, vale a dela) e lê
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view) VALUES (v_profile, v_route, true);
    SET LOCAL ROLE authenticated;
    INSERT INTO public.marketing_posts (ova_id, channel, company_id) VALUES (v_ova, 'linkedin', -1) RETURNING id INTO v_id;
    SELECT count(*) INTO v_count FROM public.marketing_posts WHERE id = v_id AND company_id = v_company AND created_user_id = v_me;
    IF v_count <> 1 THEN RAISE EXCEPTION 'TESTE falhou: com permissão, não lê o que criou'; END IF;

    -- Divulgação de outra empresa: não lê nem altera
    SELECT count(*) INTO v_count FROM public.marketing_posts WHERE id = v_other;
    IF v_count <> 0 THEN RAISE EXCEPTION 'TESTE falhou: leu divulgação de outra empresa'; END IF;
    UPDATE public.marketing_posts SET body = 'x' WHERE id = v_other;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count <> 0 THEN RAISE EXCEPTION 'TESTE falhou: alterou divulgação de outra empresa'; END IF;
    RESET ROLE;

    -- Super Admin: lê as de todas as empresas
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    UPDATE public.users SET is_admin_super = true WHERE id = v_me;
    PERFORM set_config('request.jwt.claim.sub', v_login::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_login, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_count FROM public.marketing_posts WHERE id IN (v_id, v_other);
    IF v_count <> 2 THEN RAISE EXCEPTION 'TESTE falhou: super não lê todas'; END IF;
    RESET ROLE;
END $$;

ROLLBACK;
