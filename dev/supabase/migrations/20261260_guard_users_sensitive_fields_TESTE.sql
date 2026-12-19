-- Teste da 20261260. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro e a
-- mensagem "TESTE da 20261260: tudo certo". Rode DEPOIS de aplicar a migration.
BEGIN;

CREATE FUNCTION pg_temp.entrar(p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_uuid text; v_email text;
BEGIN
    SELECT uuid::text, email INTO v_uuid, v_email FROM public.users WHERE id = p_user;
    PERFORM set_config('request.jwt.claim.sub', v_uuid, true);
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_uuid, 'role', 'authenticated', 'email', v_email)::text, true);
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
    u bigint[]; v_lider bigint; v_alvo bigint; v_admin bigint; v_super bigint;
    v_team bigint; v_emp bigint; v_outra bigint;
    v_perfil bigint; v_perfil_outra bigint; v_s1 bigint; v_s2 bigint; v_muda_status text; v_n int;
BEGIN
    -- quatro usuários com uuid e e-mail únicos, fora de visita
    SELECT array_agg(id) INTO u FROM (
        SELECT min(id) AS id FROM public.users
         WHERE uuid IS NOT NULL AND email IS NOT NULL
           AND COALESCE(is_ov_in_progress, false) = false AND COALESCE(ov_id_in_progress, 0) = 0
         GROUP BY uuid HAVING count(*) = 1 ORDER BY 1 DESC LIMIT 4) x;
    SELECT t.id, t.company_id INTO v_team, v_emp FROM public.cfg_teams t WHERE t.company_id IS NOT NULL LIMIT 1;
    SELECT c.id INTO v_outra FROM public.cfg_companies c WHERE c.id <> v_emp LIMIT 1;
    SELECT min(s.id), max(s.id) INTO v_s1, v_s2 FROM public.cfg_users_statuses s;
    IF cardinality(u) < 4 OR v_team IS NULL OR v_outra IS NULL OR v_s1 IS NULL OR v_s1 = v_s2 THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam 4 usuários, uma equipe com empresa, outra empresa ou duas situações';
    END IF;
    -- troca a situação para uma diferente da atual
    v_muda_status := format('status_id = CASE WHEN status_id IS DISTINCT FROM %s THEN %s ELSE %s END', v_s1, v_s1, v_s2);
    v_lider := u[1]; v_alvo := u[2]; v_admin := u[3]; v_super := u[4];

    -- Preparação como postgres (auth.uid() nulo: as travas não se aplicam)
    INSERT INTO public.cfg_profiles (description, company_id, department_id, is_available)
        VALUES ('TESTE 20261260 empresa', v_emp, v_emp, true) RETURNING id INTO v_perfil;
    INSERT INTO public.cfg_profiles (description, company_id, department_id, is_available)
        VALUES ('TESTE 20261260 outra', v_outra, v_outra, true) RETURNING id INTO v_perfil_outra;
    -- líder sem perfil (logo, sem permissão de editar usuários), na mesma equipe do alvo
    UPDATE public.users SET is_admin = false, is_admin_super = false, is_team_leader = true,
                            profile_id = NULL, team_id = v_team WHERE id = v_lider;
    UPDATE public.users SET is_admin = false, is_admin_super = false, is_team_leader = false,
                            team_id = v_team WHERE id = v_alvo;
    UPDATE public.users SET is_admin = true, is_admin_super = false, team_id = v_team WHERE id = v_admin;
    UPDATE public.users SET is_admin_super = true WHERE id = v_super;

    EXECUTE 'SET LOCAL ROLE authenticated';

    -- 1) Própria linha (líder, não admin)
    PERFORM pg_temp.entrar(v_lider);
    PERFORM pg_temp.recusa('1 próprio perfil', format(
        'UPDATE public.users SET profile_id = %s WHERE id = %s', v_perfil, v_lider), 'próprio perfil');
    PERFORM pg_temp.recusa('1 própria situação', format(
        'UPDATE public.users SET %s WHERE id = %s', v_muda_status, v_lider), 'próprio perfil');
    PERFORM pg_temp.recusa('1 próprio e-mail', format(
        'UPDATE public.users SET email = ''outro.teste.20261260@example.com'' WHERE id = %s', v_lider), 'próprio e-mail');
    PERFORM pg_temp.recusa('1 próprio uuid', format(
        'UPDATE public.users SET uuid = gen_random_uuid() WHERE id = %s', v_lider), 'identificador de login');
    PERFORM pg_temp.recusa('1 segunda linha com perfil', format(
        'INSERT INTO public.users (uuid, email, created_at, profile_id) SELECT uuid, ''x.teste.20261260@example.com'', now(), %s FROM public.users WHERE id = %s',
        v_perfil, v_lider), 'Somente administrador pode cadastrar');
    -- salvar o perfil reenviando os mesmos valores continua funcionando
    UPDATE public.users SET profile_id = profile_id, status_id = status_id, name_short = name_short WHERE id = v_lider;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 1 salvar o próprio perfil sem mudanças não gravou'; END IF;

    -- 2) Líder em outra linha da mesma empresa (RLS deixa), sem permissão de usuários
    PERFORM pg_temp.recusa('2 perfil de colega', format(
        'UPDATE public.users SET profile_id = %s WHERE id = %s', v_perfil, v_alvo), 'quem pode editar usuários');
    PERFORM pg_temp.recusa('2 e-mail de colega', format(
        'UPDATE public.users SET email = ''outro.teste.20261260@example.com'' WHERE id = %s', v_alvo), 'Somente administrador pode alterar o e-mail');

    -- 3) Administrador da empresa
    PERFORM pg_temp.entrar(v_admin);
    UPDATE public.users SET profile_id = v_perfil WHERE id = v_alvo;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 3 admin não mudou o perfil do usuário'; END IF;
    PERFORM pg_temp.recusa('3 perfil de outra empresa', format(
        'UPDATE public.users SET profile_id = %s WHERE id = %s', v_perfil_outra, v_alvo), 'não é da sua empresa');
    PERFORM pg_temp.recusa('3 uuid de outro', format(
        'UPDATE public.users SET uuid = gen_random_uuid() WHERE id = %s', v_alvo), 'identificador de login');
    PERFORM pg_temp.recusa('3 linha de super admin', format(
        'UPDATE public.users SET %s WHERE id = %s', v_muda_status, v_super), 'Somente super administrador');
    PERFORM pg_temp.recusa('3 próprio perfil', format(
        'UPDATE public.users SET profile_id = %s WHERE id = %s', v_perfil, v_admin), 'próprio perfil');

    -- 4) Super admin faz tudo
    PERFORM pg_temp.entrar(v_super);
    UPDATE public.users SET profile_id = v_perfil_outra WHERE id = v_alvo;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 4 super admin não mudou o perfil'; END IF;

    EXECUTE 'RESET ROLE';
    RAISE NOTICE 'TESTE da 20261260: tudo certo';
END $$;

ROLLBACK;
