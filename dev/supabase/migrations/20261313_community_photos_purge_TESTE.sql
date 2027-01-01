-- Teste da 20261313. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 1 usuário.
BEGIN;

DO $$
DECLARE
    v_user bigint; v_id bigint; v_case text; v_days int; v_reported boolean; v_expected boolean; v_path text; v_purge boolean;
BEGIN
    SELECT min(id) INTO v_user FROM public.users;
    IF v_user IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: nenhum usuário.'; END IF;

    FOR v_case, v_days, v_reported, v_expected IN VALUES
        ('ativa', NULL::int, false, false),
        ('excluída agora', 0, false, false),
        ('excluída há 29 dias', 29, false, false),
        ('excluída há 31 dias', 31, false, true),
        ('excluída há 31 dias e denunciada', 31, true, false)
    LOOP
        v_path := 'community/' || v_user || '/' || gen_random_uuid() || '.webp';
        INSERT INTO public.community_posts (client_uuid, author_id, audience, photos)
        VALUES (gen_random_uuid(), v_user, 'ALL', ARRAY[v_path]) RETURNING id INTO v_id;
        IF v_days IS NOT NULL THEN
            UPDATE public.community_posts SET is_deleted = true WHERE id = v_id;
            IF (SELECT deleted_at FROM public.community_posts WHERE id = v_id) IS NULL THEN RAISE EXCEPTION 'TESTE falhou: sem data de exclusão'; END IF;
            UPDATE public.community_posts SET deleted_at = deleted_at - make_interval(days => v_days) WHERE id = v_id;
        END IF;
        IF v_reported THEN
            INSERT INTO public.content_reports (source, reporter_id, author_id, community_post_id, content, reason)
            VALUES ('POST', v_user, v_user, v_id, 'teste', 'OTHER');
        END IF;
        v_purge := public.fn_community_photos_to_purge(ARRAY[v_path]) = ARRAY[v_path];
        IF v_purge IS DISTINCT FROM v_expected THEN RAISE EXCEPTION 'TESTE falhou: % (apagaria = %)', v_case, v_purge; END IF;
    END LOOP;

    IF public.fn_community_photos_to_purge(ARRAY['community/1/nunca-publicada.webp', 'companies/1/x.jpg']) <> ARRAY['community/1/nunca-publicada.webp'] THEN
        RAISE EXCEPTION 'TESTE falhou: foto nunca publicada ou arquivo de fora da Comunidade';
    END IF;
    IF public.fn_community_photos_to_purge('{}') <> '{}' THEN RAISE EXCEPTION 'TESTE falhou: lista vazia'; END IF;
    IF NOT has_function_privilege('anon', 'public.fn_community_photos_to_purge(text[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'TESTE falhou: o Worker não consegue perguntar';
    END IF;
END $$;

ROLLBACK;
