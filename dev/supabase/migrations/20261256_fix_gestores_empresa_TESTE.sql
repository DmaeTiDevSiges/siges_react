-- Teste da 20261256. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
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
    u bigint[]; t bigint[]; v_contract bigint; v_comum bigint; v_admin bigint; v_n int;
BEGIN
    SELECT id INTO v_contract FROM public.contracts ORDER BY id DESC LIMIT 1;
    SELECT array_agg(id) INTO u FROM (
        SELECT min(id) AS id FROM public.users
         WHERE COALESCE(is_admin_super, false) = false AND uuid IS NOT NULL
           AND COALESCE(is_ov_in_progress, false) = false AND COALESCE(ov_id_in_progress, 0) = 0
         GROUP BY uuid HAVING count(*) = 1 ORDER BY 1 DESC LIMIT 2) x;
    -- Usuário comum é líder: hoje só líder e administrador trocam de equipe.
    -- duas equipes da mesma empresa e uma de outra
    SELECT array[a.id, b.id, c.id] INTO t
      FROM public.cfg_teams a
      JOIN public.cfg_teams b ON b.company_id = a.company_id AND b.id <> a.id
      JOIN public.cfg_teams c ON c.company_id <> a.company_id
     WHERE a.company_id IS NOT NULL LIMIT 1;
    IF v_contract IS NULL OR cardinality(u) < 2 OR t IS NULL THEN
        RAISE EXCEPTION 'TESTE incompleto: faltam contrato, 2 usuários ou equipes em duas empresas';
    END IF;
    v_comum := u[1]; v_admin := u[2];

    UPDATE public.users SET is_admin = false, is_team_leader = true, profile_id = NULL, team_id = t[1], company_id = NULL WHERE id = v_comum;
    UPDATE public.users SET is_admin = true WHERE id = v_admin;

    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM pg_temp.entrar(v_comum);

    -- 1) Usuário comum não grava gestor, mas lê
    PERFORM pg_temp.recusa('1 inserir gestor', format(
        'INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted) VALUES (%s, %s, ''manager'', false)', v_contract, v_comum),
        'row-level security');
    UPDATE public.contracts_managers SET role = 'manager' WHERE contract_id = v_contract;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 0 THEN RAISE EXCEPTION 'TESTE falhou: 1 usuário comum alterou gestor'; END IF;
    PERFORM count(*) FROM public.contracts_managers;

    -- 2) Troca de equipe na mesma empresa continua livre; para outra empresa, não
    UPDATE public.users SET team_id = t[2] WHERE id = v_comum;
    PERFORM pg_temp.recusa('2 equipe de outra empresa', format('UPDATE public.users SET team_id = %s WHERE id = %s', t[3], v_comum), 'Somente administrador pode mudar o usuário de empresa');
    PERFORM pg_temp.recusa('2 empresa sem equipe', format('UPDATE public.users SET team_id = NULL, company_id = (SELECT company_id FROM public.cfg_teams WHERE id = %s) WHERE id = %s', t[3], v_comum), 'Somente administrador');

    -- 3) Usuário comum não muda a empresa da própria equipe
    PERFORM pg_temp.recusa('3 empresa da equipe', format('UPDATE public.cfg_teams SET company_id = (SELECT company_id FROM public.cfg_teams WHERE id = %s) WHERE id = %s', t[3], t[2]), 'Somente administrador pode mudar a empresa');

    -- 4) Administrador faz tudo
    PERFORM pg_temp.entrar(v_admin);
    INSERT INTO public.contracts_managers (contract_id, manager_id, role, is_deleted) VALUES (v_contract, v_comum, 'viewer', false);
    UPDATE public.users SET team_id = t[3] WHERE id = v_comum;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION 'TESTE falhou: 4 administrador não mudou o usuário de empresa'; END IF;

    EXECUTE 'RESET ROLE';
    RAISE NOTICE 'TESTE da 20261256: tudo certo';
END $$;

ROLLBACK;
