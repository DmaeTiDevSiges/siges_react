-- Teste da 20261261. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro e a
-- mensagem "TESTE da 20261261: tudo certo". Rode DEPOIS de aplicar a migration.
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
    u bigint[]; v_comum bigint; v_admin bigint; v_novo uuid;
    v_email text := 'teste.20261261.' || floor(random() * 1e9)::bigint || '@example.com';
BEGIN
    SELECT array_agg(id) INTO u FROM (
        SELECT min(id) AS id FROM public.users
         WHERE uuid IS NOT NULL
           AND COALESCE(is_ov_in_progress, false) = false AND COALESCE(ov_id_in_progress, 0) = 0
         GROUP BY uuid HAVING count(*) = 1 ORDER BY 1 DESC LIMIT 2) x;
    IF cardinality(u) < 2 THEN RAISE EXCEPTION 'TESTE incompleto: faltam 2 usuários'; END IF;
    v_comum := u[1]; v_admin := u[2];

    UPDATE public.users SET is_admin = false, is_admin_super = false, is_team_leader = false WHERE id = v_comum;
    UPDATE public.users SET is_admin = true, is_admin_super = false WHERE id = v_admin;

    EXECUTE 'SET LOCAL ROLE authenticated';

    -- 1) Usuário comum não cria login
    PERFORM pg_temp.entrar(v_comum);
    PERFORM pg_temp.recusa('1 comum cria login', format(
        'SELECT public.fc_admin_create_auth_user(%L, ''senha123'', ''x'')', v_email), 'Somente administrador');

    -- 2) Administrador cria; e-mail repetido, inválido e senha curta são recusados
    PERFORM pg_temp.entrar(v_admin);
    v_novo := public.fc_admin_create_auth_user(upper(v_email), 'senha123', 'Teste 20261261');
    PERFORM pg_temp.recusa('2 e-mail repetido', format(
        'SELECT public.fc_admin_create_auth_user(%L, ''senha123'')', v_email), 'Já existe um login');
    PERFORM pg_temp.recusa('2 e-mail inválido',
        'SELECT public.fc_admin_create_auth_user(''sem-arroba'', ''senha123'')', 'E-mail inválido');
    PERFORM pg_temp.recusa('2 senha curta', format(
        'SELECT public.fc_admin_create_auth_user(%L, ''123'')', 'outro.' || v_email), 'pelo menos 6');

    EXECUTE 'RESET ROLE';

    -- 3) Conferência como postgres: login, identidade e linha em public.users
    IF NOT EXISTS (SELECT 1 FROM auth.users a
                    WHERE a.id = v_novo AND a.email = v_email
                      AND a.email_confirmed_at IS NOT NULL
                      AND a.encrypted_password = crypt('senha123', a.encrypted_password)) THEN
        RAISE EXCEPTION 'TESTE falhou: 3 auth.users sem o login, a confirmação ou a senha certa';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.identities i
                    WHERE i.user_id = v_novo AND i.provider = 'email' AND i.provider_id = v_novo::text) THEN
        RAISE EXCEPTION 'TESTE falhou: 3 auth.identities sem a identidade de e-mail';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.users pu WHERE pu.uuid = v_novo AND pu.email = v_email) THEN
        RAISE EXCEPTION 'TESTE falhou: 3 handle_new_user não criou a linha em public.users';
    END IF;

    RAISE NOTICE 'TESTE da 20261261: tudo certo';
END $$;

ROLLBACK;
