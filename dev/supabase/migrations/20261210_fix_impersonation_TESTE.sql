-- ==============================================================================
-- Teste da 20261210 (rodar DEPOIS de aplicar). NÃO grava nada: termina sempre em
-- erro, o que desfaz tudo. Sucesso = a mensagem "TESTE OK".
-- ==============================================================================
DO $$
DECLARE
    v_admin    public.users%ROWTYPE;
    v_comum    public.users%ROWTYPE;
    v_alvo     public.users%ROWTYPE;
    v_original text;
    v_atual    text;
    r1         json;
    r2         json;
    v_count    integer;
    v_negado   boolean;
BEGIN
    SELECT u.* INTO v_admin FROM public.users u
    JOIN auth.users a ON a.id = u.uuid WHERE u.is_admin_super IS TRUE LIMIT 1;
    SELECT u.* INTO v_comum FROM public.users u
    JOIN auth.users a ON a.id = u.uuid WHERE u.is_admin_super IS NOT TRUE LIMIT 1;
    -- Alvo sem restauração pendente.
    SELECT u.* INTO v_alvo FROM public.users u
    JOIN auth.users a ON a.id = u.uuid
    WHERE u.is_admin_super IS NOT TRUE AND u.id <> v_comum.id
      AND u.email IS NOT NULL AND a.encrypted_password IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.impersonation_password_backup b
                      WHERE b.user_uuid = u.uuid AND b.restored_at IS NULL)
    LIMIT 1;
    IF v_admin.id IS NULL OR v_comum.id IS NULL OR v_alvo.id IS NULL THEN
        RAISE EXCEPTION 'TESTE: faltam usuários (admin %, comum %, alvo %)', v_admin.id, v_comum.id, v_alvo.id;
    END IF;
    SELECT encrypted_password INTO v_original FROM auth.users WHERE id = v_alvo.uuid;

    -- 1) sem usuário autenticado (n8n, anon): recusa
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    v_negado := false;
    BEGIN
        PERFORM public.generate_impersonation_link(v_alvo.id);
    EXCEPTION WHEN insufficient_privilege THEN v_negado := true;
    END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: gerou senha sem usuário autenticado'; END IF;

    -- 2) usuário comum: recusa nas duas funções
    PERFORM set_config('request.jwt.claim.sub', v_comum.uuid::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_comum.uuid)::text, true);
    v_negado := false;
    BEGIN
        PERFORM public.generate_impersonation_link(v_alvo.id);
    EXCEPTION WHEN insufficient_privilege THEN v_negado := true;
    END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: usuário comum gerou senha'; END IF;
    v_negado := false;
    BEGIN
        PERFORM public.restore_original_password(v_alvo.uuid);
    EXCEPTION WHEN insufficient_privilege THEN v_negado := true;
    END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: usuário comum restaurou senha'; END IF;

    -- 3) super admin gera a senha temporária
    PERFORM set_config('request.jwt.claim.sub', v_admin.uuid::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin.uuid)::text, true);
    r1 := public.generate_impersonation_link(v_alvo.id);
    SELECT encrypted_password INTO v_atual FROM auth.users WHERE id = v_alvo.uuid;
    IF r1->>'email' IS DISTINCT FROM v_alvo.email OR r1->>'uuid' IS DISTINCT FROM v_alvo.uuid::text
       OR extensions.crypt(r1->>'password', v_atual) IS DISTINCT FROM v_atual THEN
        RAISE EXCEPTION 'TESTE falhou: credenciais não conferem';
    END IF;

    -- 4) segunda entrada sem restaurar: continua guardando só a senha original
    r2 := public.generate_impersonation_link(v_alvo.id);
    SELECT count(*) INTO v_count FROM public.impersonation_password_backup
    WHERE user_uuid = v_alvo.uuid AND restored_at IS NULL;
    IF v_count <> 1 THEN RAISE EXCEPTION 'TESTE falhou: % backups pendentes', v_count; END IF;

    -- 5) restaurar devolve a senha original
    PERFORM public.restore_original_password(v_alvo.uuid);
    SELECT encrypted_password INTO v_atual FROM auth.users WHERE id = v_alvo.uuid;
    IF v_atual IS DISTINCT FROM v_original THEN RAISE EXCEPTION 'TESTE falhou: senha original não voltou'; END IF;

    -- 6) super admin não entra como si mesmo
    v_negado := false;
    BEGIN
        PERFORM public.generate_impersonation_link(v_admin.id);
    EXCEPTION WHEN invalid_parameter_value THEN v_negado := true;
    END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: entrou como si mesmo'; END IF;

    -- 7) permissões
    IF NOT has_function_privilege('authenticated', 'public.generate_impersonation_link(bigint, text, text)', 'execute')
       OR NOT has_function_privilege('authenticated', 'public.restore_original_password(uuid)', 'execute')
       OR has_function_privilege('anon', 'public.generate_impersonation_link(bigint, text, text)', 'execute')
       OR has_function_privilege('anon', 'public.restore_original_password(uuid)', 'execute')
       OR has_table_privilege('authenticated', 'public.impersonation_password_backup', 'select') THEN
        RAISE EXCEPTION 'TESTE falhou: permissões incorretas';
    END IF;

    RAISE EXCEPTION 'TESTE OK (alvo %): nada foi gravado', v_alvo.id;
END $$;
