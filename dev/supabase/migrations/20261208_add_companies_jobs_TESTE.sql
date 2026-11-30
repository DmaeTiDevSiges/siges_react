-- ==============================================================================
-- Teste da 20261208 (rodar DEPOIS de aplicar). NÃO grava nada: termina sempre em
-- erro, o que desfaz tudo. Sucesso = a mensagem "TESTE OK".
-- ==============================================================================
DO $$
DECLARE
    u          public.users%ROWTYPE;   -- usuário comum, líder de equipe
    v_admin    uuid;
    v_super    uuid;
    v_company  bigint;
    v_team2    bigint;                 -- equipe de outra empresa
    v_company2 bigint;
    v_visit    bigint;
    j1         bigint;                 -- cargo "da época"
    j2         bigint;                 -- promoção
    j_other    bigint;                 -- cargo da outra empresa
    v_row      bigint;
    v_got      bigint;
    v_state    text;
BEGIN
    SELECT x.* INTO u FROM public.users x
      JOIN public.cfg_teams t ON t.id = x.team_id
     WHERE NOT COALESCE(x.is_admin, false) AND NOT COALESCE(x.is_admin_super, false)
     ORDER BY x.id LIMIT 1;
    IF u.id IS NULL THEN RAISE EXCEPTION 'TESTE: nenhum usuário comum com equipe'; END IF;
    SELECT company_id INTO v_company FROM public.cfg_teams WHERE id = u.team_id;
    SELECT id, company_id INTO v_team2, v_company2 FROM public.cfg_teams
     WHERE company_id <> v_company ORDER BY id LIMIT 1;
    IF v_team2 IS NULL THEN RAISE EXCEPTION 'TESTE: nenhuma equipe de outra empresa'; END IF;
    SELECT uuid INTO v_admin FROM public.users WHERE is_admin_super AND id <> u.id ORDER BY id LIMIT 1;
    v_super := v_admin;
    IF v_admin IS NULL THEN RAISE EXCEPTION 'TESTE: nenhum super admin'; END IF;
    SELECT id INTO v_visit FROM public.orders_visits ORDER BY id DESC LIMIT 1;

    -- preparação (sem usuário logado)
    PERFORM set_config('request.jwt.claims', '', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    UPDATE public.users SET is_team_leader = true, is_ov_in_progress = false, ov_id_in_progress = 0 WHERE id = u.id;
    INSERT INTO public.cfg_companies_jobs (company_id, code, description)
        VALUES (v_company, 'TST-1', 'Cargo teste 1') RETURNING id INTO j1;
    INSERT INTO public.cfg_companies_jobs (company_id, code, description)
        VALUES (v_company, 'TST-2', 'Cargo teste 2') RETURNING id INTO j2;
    INSERT INTO public.cfg_companies_jobs (company_id, code, description)
        VALUES (v_company2, 'TST-3', 'Cargo teste 3') RETURNING id INTO j_other;

    -- código repetido na empresa, com outra caixa
    BEGIN
        INSERT INTO public.cfg_companies_jobs (company_id, code, description) VALUES (v_company, ' tst-1 ', 'x');
        RAISE EXCEPTION 'TESTE falhou: aceitou código repetido';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    -- cargo de outra empresa
    v_state := NULL;
    BEGIN
        UPDATE public.users SET company_job_id = j_other WHERE id = u.id;
    EXCEPTION WHEN check_violation THEN v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '23514' THEN RAISE EXCEPTION 'TESTE falhou: aceitou cargo de outra empresa'; END IF;

    UPDATE public.users SET company_job_id = j1 WHERE id = u.id;

    -- usuário comum logado
    PERFORM set_config('request.jwt.claims', json_build_object('sub', u.uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', u.uuid::text, true);

    -- não admin não define cargo
    v_state := NULL;
    BEGIN
        UPDATE public.users SET company_job_id = j2 WHERE id = u.id;
    EXCEPTION WHEN insufficient_privilege THEN v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'TESTE falhou: não admin alterou o cargo'; END IF;

    -- equipe: inclusão copia o cargo atual, ignorando o valor enviado
    DELETE FROM public.orders_visits_teams WHERE ov_id = v_visit AND user_id = u.id;
    INSERT INTO public.orders_visits_teams (ov_id, user_id, is_leader, company_job_id)
        VALUES (v_visit, u.id, false, j2) RETURNING id, company_job_id INTO v_row, v_got;
    IF v_got IS DISTINCT FROM j1 THEN RAISE EXCEPTION 'TESTE falhou (inclusão na equipe): %', v_got; END IF;

    -- aprovação grava o cargo da época
    UPDATE public.orders_visits
       SET ov_reported_user_id = u.id, ov_reported_at = timezone('America/Sao_Paulo', now())
     WHERE id = v_visit RETURNING ov_reported_company_job_id INTO v_got;
    IF v_got IS DISTINCT FROM j1 THEN RAISE EXCEPTION 'TESTE falhou (relatar): %', v_got; END IF;

    -- promoção não muda o histórico
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
    UPDATE public.users SET company_job_id = j2 WHERE id = u.id;
    UPDATE public.orders_visits_teams SET order_id = 1, company_job_id = j2
     WHERE id = v_row RETURNING company_job_id INTO v_got;
    IF v_got IS DISTINCT FROM j1 THEN RAISE EXCEPTION 'TESTE falhou (equipe após promoção): %', v_got; END IF;
    UPDATE public.orders_visits SET ov_reported_company_job_id = j2
     WHERE id = v_visit RETURNING ov_reported_company_job_id INTO v_got;
    IF v_got IS DISTINCT FROM j1 THEN RAISE EXCEPTION 'TESTE falhou (relato após promoção): %', v_got; END IF;

    -- limpar o usuário da etapa limpa o cargo
    UPDATE public.orders_visits SET ov_reported_user_id = NULL, ov_reported_at = NULL
     WHERE id = v_visit RETURNING ov_reported_company_job_id INTO v_got;
    IF v_got IS NOT NULL THEN RAISE EXCEPTION 'TESTE falhou (limpar relato): %', v_got; END IF;

    -- cargo usado: código e descrição travados; inativar pode
    v_state := NULL;
    BEGIN
        UPDATE public.cfg_companies_jobs SET code = 'TST-X' WHERE id = j1;
    EXCEPTION WHEN check_violation THEN v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '23514' THEN RAISE EXCEPTION 'TESTE falhou: alterou código de cargo usado'; END IF;
    v_state := NULL;
    BEGIN
        UPDATE public.cfg_companies_jobs SET description = 'Outra' WHERE id = j1;
    EXCEPTION WHEN check_violation THEN v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '23514' THEN RAISE EXCEPTION 'TESTE falhou: alterou descrição de cargo usado'; END IF;
    UPDATE public.cfg_companies_jobs SET is_available = false WHERE id = j1;

    -- líder não admin muda para equipe de outra empresa: cargo sai, sem erro
    PERFORM set_config('request.jwt.claims', json_build_object('sub', u.uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', u.uuid::text, true);
    UPDATE public.users SET team_id = v_team2 WHERE id = u.id RETURNING company_job_id INTO v_got;
    IF v_got IS NOT NULL THEN RAISE EXCEPTION 'TESTE falhou (troca de empresa): %', v_got; END IF;

    -- RLS: quem não é super admin não cria cargo; super admin cria
    EXECUTE 'SET LOCAL ROLE authenticated';
    v_state := NULL;
    BEGIN
        INSERT INTO public.cfg_companies_jobs (company_id, code, description) VALUES (v_company, 'TST-4', 'x');
    EXCEPTION WHEN insufficient_privilege THEN v_state := SQLSTATE;
    END;
    IF v_state IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'TESTE falhou: usuário comum criou cargo'; END IF;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_super, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_super::text, true);
    INSERT INTO public.cfg_companies_jobs (company_id, code, description) VALUES (v_company, 'TST-5', 'x');
    EXECUTE 'RESET ROLE';

    RAISE EXCEPTION 'TESTE OK (usuário %, visita %): nada foi gravado', u.id, v_visit;
END $$;
