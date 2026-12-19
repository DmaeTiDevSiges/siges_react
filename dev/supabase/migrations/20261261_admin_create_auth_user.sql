-- ============================================================================
-- Migration: 20261261_admin_create_auth_user.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261260.
--
-- Problema (revisão de segurança de 19/12/2026):
--   O cadastro de usuário do app (usersService.createUser) usava
--   auth.signUp com a chave pública. Para isso funcionar, o cadastro público do
--   GoTrue precisa ficar ABERTO — e aí qualquer pessoa com a chave pública (que
--   vai no app) cria uma conta, já confirmada, e vira usuário "logado".
--
-- O que muda:
--   * fc_admin_create_auth_user cria o login (auth.users + auth.identities)
--     direto no banco, só para administrador (is_admin ou is_admin_super).
--     O gatilho handle_new_user cria a linha em public.users, como antes; o app
--     grava equipe, perfil etc. logo em seguida, como antes.
--   * Depois de publicar o app novo, FECHE o cadastro público no GoTrue:
--     GOTRUE_DISABLE_SIGNUP=true (Easypanel → serviço auth) e reinicie o auth.
--
-- O login nasce confirmado (email_confirmed_at = agora), igual ao signUp com a
-- confirmação de e-mail desligada, que é como o servidor está hoje.
-- Senha com bcrypt (pgcrypto), o mesmo formato do GoTrue — já usado pela
-- impersonação (20261210).
--
-- Idempotente. Reverter: 20261261_admin_create_auth_user_DOWN.sql
-- Teste: 20261261_admin_create_auth_user_TESTE.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_caller()') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fn_users_caller';
    END IF;
    IF to_regprocedure('extensions.crypt(text, text)') IS NULL
       AND to_regprocedure('public.crypt(text, text)') IS NULL THEN
        RAISE EXCEPTION 'pgcrypto ausente (crypt)';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fc_admin_create_auth_user(
    p_email    text,
    p_password text,
    p_name     text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_email text := lower(btrim(COALESCE(p_email, '')));
    v_id    uuid := gen_random_uuid();
    v_now   timestamptz := now();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.fn_users_caller() c
                    WHERE c.is_admin OR c.is_admin_super) THEN
        RAISE EXCEPTION 'Somente administrador pode cadastrar usuários.' USING ERRCODE = '42501';
    END IF;

    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'E-mail inválido.' USING ERRCODE = '22023';
    END IF;
    IF length(COALESCE(p_password, '')) < 6 THEN
        RAISE EXCEPTION 'A senha precisa ter pelo menos 6 caracteres.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users a WHERE lower(a.email) = v_email) THEN
        RAISE EXCEPTION 'Já existe um login com este e-mail.' USING ERRCODE = '23505';
    END IF;

    -- Colunas de texto do GoTrue vão com '' (não NULL): o GoTrue falha ao ler NULL nelas.
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) VALUES (
        '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
        v_email, crypt(p_password, gen_salt('bf')),
        v_now,
        jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
        jsonb_build_object('name', p_name),
        v_now, v_now,
        '', '', '', '',
        '', '', '', ''
    );

    INSERT INTO auth.identities (
        id, provider_id, user_id, identity_data, provider, created_at, updated_at
    ) VALUES (
        gen_random_uuid(), v_id::text, v_id,
        jsonb_build_object('sub', v_id::text, 'email', v_email,
                           'email_verified', true, 'phone_verified', false),
        'email', v_now, v_now
    );

    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fc_admin_create_auth_user(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_admin_create_auth_user(text, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
