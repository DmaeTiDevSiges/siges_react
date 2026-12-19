-- Teste da 20261259. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro e a
-- mensagem "TESTE da 20261259: tudo certo". Rode DEPOIS de aplicar a migration.
BEGIN;

CREATE FUNCTION pg_temp.entrar(p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid text;
BEGIN
    SELECT uuid::text INTO v_uuid FROM public.users WHERE id = p_user;
    PERFORM set_config('request.jwt.claim.sub', v_uuid, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
END $$;

CREATE FUNCTION pg_temp.recusa(p_caso text, p_sql text, p_espera text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_msg text;
BEGIN
    BEGIN
        EXECUTE p_sql;
    EXCEPTION WHEN OTHERS THEN
        v_msg := SQLSTATE || ' ' || SQLERRM;
    END;
    IF v_msg IS NULL THEN RAISE EXCEPTION 'TESTE falhou: % — foi aceito', p_caso; END IF;
    IF position(p_espera IN v_msg) = 0 THEN
        RAISE EXCEPTION 'TESTE falhou: % — esperava "%", veio "%"', p_caso, p_espera, v_msg;
    END IF;
END $$;

DO $$
DECLARE
    u bigint[]; v_comum bigint; v_admin bigint; v_super bigint;
    v_team bigint; v_emp bigint; v_outra bigint;
    v_perfil bigint; v_perfil_outra bigint; v_rota bigint; v_oculta bigint;
    v_n int;
BEGIN
    -- três usuários com uuid único, fora de visita
    SELECT array_agg(id) INTO u FROM (
        SELECT min(id) AS id FROM public.users
         WHERE uuid IS NOT NULL
           AND COALESCE(is_ov_in_progress, false) = false AND COALESCE(ov_id_in_progress, 0) = 0
         GROUP BY uuid HAVING count(*) = 1 ORDER BY 1 DESC LIMIT 3) x;
    SELECT t.id, t.company_id INTO v_team, v_emp FROM public.cfg_teams t WHERE t.company_id IS NOT NULL LIMIT 1;
    SELECT c.id INTO v_outra FROM public.cfg_companies c WHERE c.id <> v_emp LIMIT 1;
    IF cardinality(u) < 3 OR v_team IS NULL OR v_outra IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam 3 usuários, uma equipe com empresa ou uma segunda empresa';
    END IF;
    v_comum := u[1]; v_admin := u[2]; v_super := u[3];

    -- Preparação como postgres (auth.uid() nulo: as travas não se aplicam)
    UPDATE public.users SET is_admin = false, is_admin_super = false, is_team_leader = false WHERE id = v_comum;
    UPDATE public.users SET is_admin = true,  is_admin_super = false, team_id = v_team WHERE id = v_admin;
    UPDATE public.users SET is_admin_super = true WHERE id = v_super;

    INSERT INTO public.cfg_profiles (description, company_id, department_id, is_available)
        VALUES ('TESTE 20261259 empresa', v_emp, v_emp, true) RETURNING id INTO v_perfil;
    INSERT INTO public.cfg_profiles (description, company_id, department_id, is_available)
        VALUES ('TESTE 20261259 outra', v_outra, v_outra, true) RETURNING id INTO v_perfil_outra;
    INSERT INTO public.cfg_routes (route_key, route_path, description, is_available, is_visible_to_admin)
        VALUES ('teste_20261259_visivel', '/teste-visivel', 'TESTE visível', true, true) RETURNING id INTO v_rota;
    INSERT INTO public.cfg_routes (route_key, route_path, description, is_available, is_visible_to_admin)
        VALUES ('teste_20261259_oculta', '/teste-oculta', 'TESTE oculta', true, false) RETURNING id INTO v_oculta;
    -- acesso à rota oculta dado "pelo super admin"
    INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_view) VALUES (v_perfil, v_oculta, true);

    EXECUTE 'SET LOCAL ROLE authenticated';

    -- 1) Usuário comum: lê, mas não grava nada
    PERFORM pg_temp.entrar(v_comum);
    PERFORM count(*) FROM public.cfg_profiles;
    PERFORM count(*) FROM public.cfg_routes;
    PERFORM pg_temp.recusa('1 inserir acesso', format(
        'INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_edit) VALUES (%s, %s, true)', v_perfil, v_rota),
        'row-level security');
    UPDATE public.cfg_profiles_access SET can_edit = true WHERE profile_id = v_perfil;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: 1 usuário comum alterou acesso'; END IF;
    PERFORM pg_temp.recusa('1 RPC de permissões', format(
        'SELECT public.fc_update_profile_routes(%s, ''[{"route_id": %s, "can_edit": true}]''::jsonb)', v_perfil, v_rota),
        'Somente administrador');
    PERFORM pg_temp.recusa('1 criar rota', 'INSERT INTO public.cfg_routes (route_key, route_path, description) VALUES (''x'', ''/x'', ''x'')',
        'row-level security');
    PERFORM pg_temp.recusa('1 criar perfil', format(
        'INSERT INTO public.cfg_profiles (description, company_id) VALUES (''x'', %s)', v_emp), 'row-level security');
    SELECT count(*) INTO v_n FROM public.api_keys;
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: 1 usuário comum leu api_keys'; END IF;

    -- 2) Administrador da empresa
    PERFORM pg_temp.entrar(v_admin);
    PERFORM public.fc_update_profile_routes(v_perfil,
        format('[{"route_id": %s, "can_view": true, "can_edit": true}, {"route_id": %s, "can_view": false}]', v_rota, v_oculta)::jsonb);
    IF NOT EXISTS (SELECT 1 FROM public.cfg_profiles_access WHERE profile_id = v_perfil AND route_id = v_rota AND can_edit) THEN
        RAISE EXCEPTION 'TESTE falhou: 2 admin não gravou a rota visível';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.cfg_profiles_access WHERE profile_id = v_perfil AND route_id = v_oculta AND can_view) THEN
        RAISE EXCEPTION 'TESTE falhou: 2 o acesso à rota oculta dado pelo super admin sumiu';
    END IF;
    PERFORM pg_temp.recusa('2 RPC em perfil de outra empresa', format(
        'SELECT public.fc_update_profile_routes(%s, ''[]''::jsonb)', v_perfil_outra), 'Somente administrador');
    PERFORM pg_temp.recusa('2 acesso direto a rota oculta', format(
        'INSERT INTO public.cfg_profiles_access (profile_id, route_id, can_edit) VALUES (%s, %s, true)', v_perfil, v_oculta),
        'row-level security');
    PERFORM pg_temp.recusa('2 perfil em outra empresa', format(
        'INSERT INTO public.cfg_profiles (description, company_id) VALUES (''x'', %s)', v_outra), 'row-level security');
    PERFORM pg_temp.recusa('2 mover perfil para outra empresa', format(
        'UPDATE public.cfg_profiles SET company_id = %s WHERE id = %s', v_outra, v_perfil), 'row-level security');
    INSERT INTO public.cfg_profiles (description, company_id, department_id, is_available) VALUES ('TESTE admin', v_emp, v_emp, true);
    UPDATE public.cfg_profiles SET description = 'TESTE 20261259 renomeado' WHERE id = v_perfil;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 2 admin não renomeou perfil da empresa'; END IF;
    PERFORM pg_temp.recusa('2 criar rota', 'INSERT INTO public.cfg_routes (route_key, route_path, description) VALUES (''x'', ''/x'', ''x'')',
        'row-level security');

    -- 3) Super admin faz tudo
    PERFORM pg_temp.entrar(v_super);
    PERFORM public.fc_update_profile_routes(v_perfil_outra, format('[{"route_id": %s, "can_view": true}]', v_oculta)::jsonb);
    UPDATE public.cfg_routes SET description = 'TESTE super' WHERE id = v_rota;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 3 super admin não alterou rota'; END IF;
    PERFORM count(*) FROM public.api_keys;

    EXECUTE 'RESET ROLE';
    RAISE NOTICE 'TESTE da 20261259: tudo certo';
END $$;

ROLLBACK;
