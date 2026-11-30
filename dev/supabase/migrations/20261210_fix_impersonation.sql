-- =============================================================================
-- Migration: corrige a impersonação (erro 500) e passa a exigir super admin
-- Date: 2026-12-10
-- Aplicar DEPOIS da 20261209_lock_impersonation.sql.
--
-- Causa do 500: search_path = public (20260913) escondia o pgcrypto, que fica
-- no schema extensions.
--
-- Mudanças:
--   * o app chama as funções direto (supabase.rpc); o n8n sai do fluxo;
--   * as duas funções exigem super admin (auth.uid()). Chamadas sem usuário
--     autenticado, como as dos webhooks antigos, são recusadas;
--   * o backup guarda só a senha original: não sobrescreve um pendente;
--   * restaura o backup pendente mais antigo.
--
-- Mesmas assinaturas: p_redirect_to e p_service_role_key não são usados.
-- Idempotente.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.generate_impersonation_link(
    p_target_user_id bigint,
    p_redirect_to text DEFAULT NULL,
    p_service_role_key text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_uuid uuid;
    v_email text;
    v_temp_password text;
    v_original_password text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.users u
                   WHERE u.uuid = auth.uid() AND u.is_admin_super IS TRUE) THEN
        RAISE EXCEPTION 'Apenas super admins podem entrar como outro usuário' USING ERRCODE = '42501';
    END IF;

    SELECT u.uuid, u.email INTO v_uuid, v_email
    FROM public.users u
    WHERE u.id = p_target_user_id;

    IF v_uuid IS NULL THEN
        RAISE EXCEPTION 'Usuário não encontrado' USING ERRCODE = 'P0002';
    END IF;
    IF v_uuid = auth.uid() THEN
        RAISE EXCEPTION 'Você já está na sua própria conta' USING ERRCODE = '22023';
    END IF;
    IF v_email IS NULL THEN
        RAISE EXCEPTION 'Usuário sem email' USING ERRCODE = '22023';
    END IF;

    -- Trava a linha: duas entradas simultâneas não duplicam o backup.
    SELECT a.encrypted_password INTO v_original_password
    FROM auth.users a
    WHERE a.id = v_uuid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuário sem login cadastrado' USING ERRCODE = 'P0002';
    END IF;

    IF v_original_password IS NOT NULL THEN
        INSERT INTO public.impersonation_password_backup
            (user_uuid, user_email, original_encrypted_password)
        SELECT v_uuid, v_email, v_original_password
        WHERE NOT EXISTS (SELECT 1 FROM public.impersonation_password_backup b
                          WHERE b.user_uuid = v_uuid AND b.restored_at IS NULL);
    END IF;

    v_temp_password := encode(gen_random_bytes(18), 'hex');

    UPDATE auth.users
    SET encrypted_password = crypt(v_temp_password, gen_salt('bf')),
        updated_at = now()
    WHERE id = v_uuid;

    RETURN json_build_object('email', v_email, 'password', v_temp_password, 'uuid', v_uuid);
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_original_password(p_user_uuid uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_original_password text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.users u
                   WHERE u.uuid = auth.uid() AND u.is_admin_super IS TRUE) THEN
        RAISE EXCEPTION 'Apenas super admins podem restaurar a senha' USING ERRCODE = '42501';
    END IF;

    SELECT b.original_encrypted_password INTO v_original_password
    FROM public.impersonation_password_backup b
    WHERE b.user_uuid = p_user_uuid AND b.restored_at IS NULL
    ORDER BY b.backed_up_at, b.id
    LIMIT 1;

    IF v_original_password IS NULL THEN
        RAISE EXCEPTION 'Nenhum backup pendente para este usuário' USING ERRCODE = 'P0002';
    END IF;

    UPDATE auth.users
    SET encrypted_password = v_original_password,
        updated_at = now()
    WHERE id = p_user_uuid;

    UPDATE public.impersonation_password_backup
    SET restored_at = now()
    WHERE user_uuid = p_user_uuid AND restored_at IS NULL;

    RETURN json_build_object('success', true, 'uuid', p_user_uuid);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_impersonation_link(bigint, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.restore_original_password(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_impersonation_link(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_original_password(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
