-- ============================================================================
-- Migration: 20261317_community_comment_photos.sql
-- Depende de: 20261308 (Comunidade) e 20261313 (limpeza das fotos)
-- Spec: docs/superpowers/specs/2027-01-01-community-comment-photos-design.md
--
-- Comentário da Comunidade passa a aceitar até 4 fotos.
--   1. community_comments.photos e deleted_at; o texto pode ficar vazio quando há foto
--   2. fn_community_comment_save recebe p_photos (opcional: o app antigo continua comentando)
--   3. fn_community_comments devolve as fotos; fn_community_report aceita comentário sem texto
--   4. fn_community_photo_can_view: vê a foto quem pode ver o comentário
--   5. fn_community_photos_to_purge: sem isto, a limpeza diária apagaria as fotos de comentários após 30 dias
--
-- Aplicar manualmente no SQL Editor. Idempotente. Aplicar ANTES de publicar o app. O Worker r2-files não muda.
-- Se a 20261308 ou a 20261313 for reaplicada, reaplique este arquivo: elas trazem as funções antigas.
-- Reverter: 20261317_community_comment_photos_DOWN.sql · Teste: 20261317_community_comment_photos_TESTE.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.community_comments ADD COLUMN IF NOT EXISTS photos text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.community_comments ADD COLUMN IF NOT EXISTS deleted_at timestamp;
COMMENT ON COLUMN public.community_comments.photos IS 'Caminhos no bucket privado, até 4.';
COMMENT ON COLUMN public.community_comments.deleted_at IS 'Quando foi excluído; 30 dias depois as fotos são apagadas do armazenamento.';

ALTER TABLE public.community_comments DROP CONSTRAINT IF EXISTS community_comments_body_check;
ALTER TABLE public.community_comments ADD CONSTRAINT community_comments_body_check
    CHECK (char_length(body) <= 1000 AND (body <> '' OR cardinality(photos) > 0));
ALTER TABLE public.community_comments DROP CONSTRAINT IF EXISTS community_comments_photos_check;
ALTER TABLE public.community_comments ADD CONSTRAINT community_comments_photos_check CHECK (cardinality(photos) <= 4);
CREATE INDEX IF NOT EXISTS idx_community_comments_photos ON public.community_comments USING gin (photos);

-- A mesma função das publicações (20261313): preenche deleted_at ao excluir.
DROP TRIGGER IF EXISTS trg_community_comments_stamp_deleted ON public.community_comments;
CREATE TRIGGER trg_community_comments_stamp_deleted
    BEFORE UPDATE OF is_deleted ON public.community_comments
    FOR EACH ROW WHEN (NEW.is_deleted IS DISTINCT FROM OLD.is_deleted)
    EXECUTE FUNCTION public.fc_community_posts_stamp_deleted();

CREATE OR REPLACE FUNCTION public.fn_community_comments(p_post_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'id', c.id, 'post_id', c.post_id, 'body', c.body, 'photos', to_jsonb(c.photos), 'author', public.fc_community_person_json(c.author_id),
                   'mentions', public.fc_community_mentions_json(c.post_id, c.id),
                   'created_at', c.created_at, 'edited_at', c.edited_at,
                   'can_edit', c.author_id = v_me.user_id,
                   'can_delete', c.author_id = v_me.user_id OR public.fc_community_can_moderate(v_me.user_id, c.company_id)
                                 OR public.fc_community_can_moderate(v_me.user_id, p.company_id)) ORDER BY c.id), '[]')
          FROM public.community_comments c JOIN public.community_posts p ON p.id = c.post_id
         WHERE c.post_id = p_post_id AND NOT c.is_deleted AND public.fc_community_can_view_comment(v_me.user_id, c.id));
END;
$$;

-- As duas versões juntas deixariam a chamada do app antigo ambígua.
DROP FUNCTION IF EXISTS public.fn_community_comment_save(bigint, bigint, text, bigint[]);

-- p_comment_id nulo = comentário novo. Ao editar, p_photos é ignorado.
CREATE OR REPLACE FUNCTION public.fn_community_comment_save(p_comment_id bigint, p_post_id bigint, p_body text, p_mention_ids bigint[],
                                                            p_photos text[] DEFAULT '{}')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_id     bigint;
    v_author bigint;
    v_new    bigint[];
    v_body   text := COALESCE(btrim(p_body), '');
    v_photos text[] := COALESCE(p_photos, '{}');
    v_photo  text;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);
    IF NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    IF p_comment_id IS NOT NULL THEN -- editar não troca as fotos
        SELECT c.photos INTO v_photos FROM public.community_comments c
         WHERE c.id = p_comment_id AND c.post_id = p_post_id AND c.author_id = v_me.user_id AND NOT c.is_deleted;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Comentário não disponível.' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF v_body = '' AND cardinality(v_photos) = 0 THEN
        RAISE EXCEPTION 'Escreva algo ou adicione uma foto.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_body) > 1000 THEN
        RAISE EXCEPTION 'O comentário pode ter até 1.000 caracteres.' USING ERRCODE = '22023';
    END IF;

    IF p_comment_id IS NULL THEN
        IF cardinality(v_photos) > 4 THEN
            RAISE EXCEPTION 'Adicione até 4 fotos.' USING ERRCODE = '22023';
        END IF;
        -- A resposta anterior se perdeu e a pessoa tentou de novo: é o mesmo comentário.
        IF cardinality(v_photos) > 0 THEN
            SELECT c.id INTO v_id FROM public.community_comments c
             WHERE c.photos @> v_photos AND c.photos = v_photos AND c.post_id = p_post_id AND c.author_id = v_me.user_id
               AND c.body = v_body AND NOT c.is_deleted;
            IF FOUND THEN
                RETURN v_id;
            END IF;
        END IF;
        FOREACH v_photo IN ARRAY v_photos LOOP
            -- Só fotos enviadas pela própria pessoa e ainda não usadas: reusar o caminho mudaria quem pode vê-la.
            IF v_photo IS NULL
               OR v_photo !~ ('^community/' || v_me.user_id || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$')
               OR EXISTS (SELECT 1 FROM public.community_posts p WHERE p.photos @> ARRAY[v_photo])
               OR EXISTS (SELECT 1 FROM public.community_comments c WHERE c.photos @> ARRAY[v_photo]) THEN
                RAISE EXCEPTION 'Foto inválida. Envie de novo.' USING ERRCODE = '22023';
            END IF;
        END LOOP;
        INSERT INTO public.community_comments (post_id, author_id, company_id, body, photos)
        VALUES (p_post_id, v_me.user_id, v_me.company_id, v_body, v_photos) RETURNING id INTO v_id;
    ELSE
        UPDATE public.community_comments c SET body = v_body, edited_at = timezone('America/Sao_Paulo', now())
         WHERE c.id = p_comment_id AND c.post_id = p_post_id AND c.author_id = v_me.user_id AND NOT c.is_deleted
        RETURNING c.id INTO v_id;
    END IF;

    v_new := public.fc_community_save_mentions(p_post_id, v_id, v_me.user_id, p_mention_ids);
    SELECT p.author_id INTO v_author FROM public.community_posts p WHERE p.id = p_post_id;
    IF p_comment_id IS NULL AND NOT (v_author = ANY (v_new)) THEN
        PERFORM public.fc_community_notify(v_author, v_me.user_id, 'community_comment', 'Novo comentário',
                                           'comentou na sua publicação.', p_post_id);
    END IF;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_comment_save(bigint, bigint, text, bigint[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_comment_save(bigint, bigint, text, bigint[], text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_community_report(p_post_id bigint, p_comment_id bigint, p_user_id bigint, p_reason text, p_comments text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me       record;
    v_source   text;
    v_what     text;
    v_author   bigint;
    v_company  bigint;
    v_content  text;
    v_post_id  bigint;
    v_id       bigint;
    v_comments text := NULLIF(btrim(p_comments), '');
    v_reason   text := CASE p_reason
        WHEN 'OFFENSIVE'  THEN 'Ofensivo ou assédio'
        WHEN 'SEXUAL'     THEN 'Sexual'
        WHEN 'VIOLENCE'   THEN 'Violência ou ameaça'
        WHEN 'FALSE_INFO' THEN 'Informação falsa ou perigosa'
        WHEN 'OTHER'      THEN 'Outro' END;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF num_nonnulls(p_post_id, p_comment_id, p_user_id) <> 1 THEN
        RAISE EXCEPTION 'Denúncia inválida.' USING ERRCODE = '22023';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da denúncia.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_comments) > 500 THEN
        RAISE EXCEPTION 'O comentário pode ter até 500 caracteres.' USING ERRCODE = '22023';
    END IF;

    IF p_post_id IS NOT NULL THEN
        SELECT 'POST', 'uma publicação', p.author_id, p.company_id, COALESCE(NULLIF(p.body, ''), '(só fotos)'), p.id
          INTO v_source, v_what, v_author, v_company, v_content, v_post_id
          FROM public.community_posts p WHERE p.id = p_post_id AND public.fc_community_can_view(v_me.user_id, p.id);
    ELSIF p_comment_id IS NOT NULL THEN
        SELECT 'COMMENT', 'um comentário', c.author_id, c.company_id, COALESCE(NULLIF(c.body, ''), '(só fotos)'), c.post_id
          INTO v_source, v_what, v_author, v_company, v_content, v_post_id
          FROM public.community_comments c WHERE c.id = p_comment_id AND public.fc_community_can_view_comment(v_me.user_id, c.id);
    ELSIF public.fn_community_profile(p_user_id) IS NOT NULL THEN
        SELECT 'USER', 'uma pessoa (' || COALESCE(u.name_short, u.name_full, 'usuário') || ')', u.id,
               COALESCE(t.company_id, u.company_id), COALESCE(u.name_full, u.name_short, 'Usuário'), NULL
          INTO v_source, v_what, v_author, v_company, v_content, v_post_id
          FROM public.users u LEFT JOIN public.cfg_teams t ON t.id = u.team_id WHERE u.id = p_user_id;
    END IF;
    IF v_source IS NULL THEN
        RAISE EXCEPTION 'Conteúdo não disponível.' USING ERRCODE = '42501';
    END IF;
    IF v_author = v_me.user_id THEN
        RAISE EXCEPTION 'Não é possível denunciar a si mesmo.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.content_reports
           (source, reporter_id, author_id, company_id, community_post_id, community_comment_id, content, reason, comments)
    VALUES (v_source, v_me.user_id, v_author, v_me.company_id, v_post_id, p_comment_id, v_content, p_reason, v_comments)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN false;
    END IF;

    -- Super administradores e administradores da empresa do autor. Quem denunciou fica só em content_reports:
    -- a tabela de notificações ainda pode ser lida por qualquer usuário logado.
    INSERT INTO public.users_notifications (user_id_to, title, body, type, table_id, company_id, is_read, created_at)
    SELECT m.user_id, 'Denúncia na Comunidade', format('Denunciaram %s. Motivo: %s.', v_what, v_reason),
           'community_report', v_post_id, m.company_id, false, timezone('America/Sao_Paulo', now())
      FROM public.users u CROSS JOIN LATERAL public.fc_community_member(u.id) m
     WHERE (u.is_admin OR u.is_admin_super)
       AND (m.is_admin_super OR m.company_id = v_company)
       AND m.user_id NOT IN (v_author, v_me.user_id);
    RETURN true;
END;
$$;

-- Chamada pelo Worker r2-files, com o token da pessoa, a cada foto. Sem acesso = false.
CREATE OR REPLACE FUNCTION public.fn_community_photo_can_view(p_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM public.community_posts p JOIN public.users u ON u.uuid = auth.uid()
                    WHERE p.photos @> ARRAY[p_path] AND public.fc_community_can_view(u.id, p.id))
        OR EXISTS (SELECT 1 FROM public.community_comments c JOIN public.users u ON u.uuid = auth.uid()
                    WHERE c.photos @> ARRAY[p_path] AND public.fc_community_can_view_comment(u.id, c.id));
$$;

-- Chamada pela limpeza diária do Worker. Mesmas regras da 20261313, agora também para as fotos de comentários.
CREATE OR REPLACE FUNCTION public.fn_community_photos_to_purge(p_paths text[]) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT COALESCE(array_agg(x.path), '{}')
      FROM (SELECT path FROM unnest(p_paths) AS u(path) LIMIT 1000) x
     WHERE x.path LIKE 'community/%'
       AND NOT EXISTS (
           SELECT 1 FROM public.community_posts p
            WHERE p.photos @> ARRAY[x.path]
              AND (NOT p.is_deleted
                   OR p.deleted_at IS NULL
                   OR p.deleted_at > timezone('America/Sao_Paulo', now()) - interval '30 days'
                   OR EXISTS (SELECT 1 FROM public.content_reports r WHERE r.community_post_id = p.id)))
       AND NOT EXISTS (
           SELECT 1 FROM public.community_comments c JOIN public.community_posts p ON p.id = c.post_id
            WHERE c.photos @> ARRAY[x.path]
              AND (EXISTS (SELECT 1 FROM public.content_reports r WHERE r.community_comment_id = c.id)
                   -- Sai quando o comentário, ou a publicação dele, foi excluído há mais de 30 dias.
                   OR NOT (COALESCE(c.is_deleted AND c.deleted_at <= timezone('America/Sao_Paulo', now()) - interval '30 days', false)
                           OR (COALESCE(p.is_deleted AND p.deleted_at <= timezone('America/Sao_Paulo', now()) - interval '30 days', false)
                               AND NOT EXISTS (SELECT 1 FROM public.content_reports r WHERE r.community_post_id = p.id)))));
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
