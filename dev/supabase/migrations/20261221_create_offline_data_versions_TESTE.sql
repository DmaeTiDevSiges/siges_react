-- ==============================================================================
-- Teste da 20261221 (rodar DEPOIS de aplicar). NÃO grava nada: termina sempre em
-- erro, o que desfaz tudo. Sucesso = a mensagem "TESTE OK".
-- ==============================================================================
DO $$
DECLARE
    v_a      bigint;   -- setor 1
    v_b      bigint;   -- setor 2, mesma unidade
    v_u1     bigint;   -- unidade dos setores
    v_u2     bigint;   -- outra unidade
    v_user   bigint;
    n1       bigint;
    n2       bigint;
    c        bigint;
    v_json   jsonb;
    v_denied boolean := false;
BEGIN
    SELECT a.id, b.id, a.unit_id INTO v_a, v_b, v_u1
      FROM public.cfg_units_assets_tags a
      JOIN public.cfg_units_assets_tags b ON b.unit_id = a.unit_id AND b.id <> a.id
     WHERE NOT a.is_deleted AND NOT b.is_deleted
       AND NOT EXISTS (SELECT 1 FROM public.cfg_units_assets_tags_links l
                        WHERE (l.unit_asset_tag_id = a.id AND l.parent_id = b.id)
                           OR (l.unit_asset_tag_id = b.id AND l.parent_id = a.id))
     LIMIT 1;
    IF v_a IS NULL THEN RAISE EXCEPTION 'TESTE: nenhuma unidade com dois setores sem vínculo'; END IF;
    SELECT id INTO v_u2 FROM public.units WHERE id <> v_u1 ORDER BY id LIMIT 1;
    SELECT id INTO v_user FROM public.users ORDER BY id LIMIT 1;

    -- garante que as linhas de versão existam
    PERFORM public.fn_offline_bump_version('disp_unidade', v_u1);
    PERFORM public.fn_offline_bump_version('disp_unidade', v_u2);
    PERFORM public.fn_offline_bump_version('disp_cadastros', 0);

    -- 1. UPDATE de um setor
    SELECT versao INTO n1 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1;
    SELECT versao INTO n2 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u2;
    UPDATE public.cfg_units_assets_tags SET last_comments = 'teste ' || clock_timestamp() WHERE id = v_a;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1) <= n1
        THEN RAISE EXCEPTION 'TESTE falhou (1): unidade não mudou'; END IF;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u2) <> n2
        THEN RAISE EXCEPTION 'TESTE falhou (1): outra unidade mudou'; END IF;

    -- 3. INSERT e DELETE de vínculo
    SELECT versao INTO n1 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1;
    INSERT INTO public.cfg_units_assets_tags_links (unit_asset_tag_id, parent_id) VALUES (v_a, v_b);
    SELECT versao INTO n2 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1;
    IF n2 <= n1 THEN RAISE EXCEPTION 'TESTE falhou (3): inclusão de vínculo'; END IF;
    DELETE FROM public.cfg_units_assets_tags_links WHERE unit_asset_tag_id = v_a AND parent_id = v_b;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1) <= n2
        THEN RAISE EXCEPTION 'TESTE falhou (3): exclusão de vínculo'; END IF;

    -- 2. troca de unidade
    SELECT versao INTO n1 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1;
    SELECT versao INTO n2 FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u2;
    UPDATE public.cfg_units_assets_tags SET unit_id = v_u2 WHERE id = v_a;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u1) <= n1
       OR (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_unidade' AND chave = v_u2) <= n2
        THEN RAISE EXCEPTION 'TESTE falhou (2): troca de unidade'; END IF;

    -- 4. users.last_online não muda os cadastros
    SELECT versao INTO c FROM public.offline_data_versions WHERE grupo = 'disp_cadastros' AND chave = 0;
    UPDATE public.users SET last_online = timezone('America/Sao_Paulo', now()) WHERE id = v_user;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_cadastros' AND chave = 0) <> c
        THEN RAISE EXCEPTION 'TESTE falhou (4): last_online mudou a versão (há outro gatilho alterando cadastros?)'; END IF;

    -- 5. users.name_short muda
    UPDATE public.users SET name_short = left('Z' || COALESCE(name_short, ''), 10) WHERE id = v_user;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_cadastros' AND chave = 0) <= c
        THEN RAISE EXCEPTION 'TESTE falhou (5): name_short não mudou a versão'; END IF;

    -- 6. regravar sem mudar
    SELECT versao INTO c FROM public.offline_data_versions WHERE grupo = 'disp_cadastros' AND chave = 0;
    UPDATE public.units SET description = description WHERE id = v_u2;
    IF (SELECT versao FROM public.offline_data_versions WHERE grupo = 'disp_cadastros' AND chave = 0) <> c
        THEN RAISE EXCEPTION 'TESTE falhou (6): UPDATE sem mudança (units tem gatilho que altera a linha?)'; END IF;

    -- 7. permissões
    SET LOCAL ROLE authenticated;
    v_json := public.fn_offline_data_versions(ARRAY['disp_cadastros', 'disp_unidade']);
    IF NOT (v_json ? 'disp_cadastros' AND v_json ? 'disp_unidade')
        THEN RAISE EXCEPTION 'TESTE falhou (7): função não devolveu os grupos'; END IF;
    BEGIN
        INSERT INTO public.offline_data_versions (grupo, chave) VALUES ('teste', 1);
    EXCEPTION WHEN insufficient_privilege THEN v_denied := true;
    END;
    IF NOT v_denied THEN RAISE EXCEPTION 'TESTE falhou (7): INSERT direto aceito'; END IF;
    RESET ROLE;

    RAISE EXCEPTION 'TESTE OK (nada foi gravado)';
END;
$$;
