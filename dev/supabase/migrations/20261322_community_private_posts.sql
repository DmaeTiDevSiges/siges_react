-- ============================================================================
-- Migration: 20261322_community_private_posts.sql
-- Depende de: 20261314 (grupos), 20261317 (fotos nos comentários), 20261319 (foto da unidade)
--
-- Postagem privada: quem posta escolhe as pessoas por pesquisa, sem criar grupo.
--   1. community_posts: público PRIVATE, com a lista em visible_user_ids (como no grupo)
--   2. Veem: o autor e as pessoas escolhidas. Administradores só depois de uma denúncia da postagem ou de um
--      comentário dela; mesmo assim, ela não entra no feed deles: abre pelo aviso da denúncia.
--   3. As pessoas escolhidas recebem um aviso (community_private), sem o texto da postagem
--   4. Não pode ser fixada, e administrador que não a vê também não a exclui nem exclui os comentários
-- COMPANY e TEAM saíram do app, mas continuam aceitos: há postagens antigas e versões antigas do app.
--
-- Aplicar manualmente no SQL Editor. Idempotente. Aplicar ANTES de publicar a versão do app com "Privado".
-- Se a 20261308, 20261311, 20261314 ou 20261319 for reaplicada, reaplique este arquivo: elas trazem as funções antigas.
-- Reverter: 20261322_community_private_posts_DOWN.sql · Teste: 20261322_community_private_posts_TESTE.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.community_posts DROP CONSTRAINT IF EXISTS community_posts_audience_check;
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_audience_check CHECK (audience IN ('ALL', 'COMPANY', 'TEAM', 'GROUP', 'PRIVATE'));
ALTER TABLE public.community_posts DROP CONSTRAINT IF EXISTS community_posts_group_check;
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_group_check CHECK ((audience IN ('GROUP', 'PRIVATE')) = (cardinality(visible_user_ids) > 0));
COMMENT ON COLUMN public.community_posts.visible_user_ids IS
    'Quem vê uma postagem para grupo (GROUP) ou privada (PRIVATE), como estava ao publicar. Vazio nos outros públicos.';
CREATE INDEX IF NOT EXISTS idx_content_reports_community_post ON public.content_reports (community_post_id) WHERE community_post_id IS NOT NULL;

-- ÚNICO teste de quem vê a postagem. O bloqueio e as listas não valem para quem a modera, menos no privado.
CREATE OR REPLACE FUNCTION public.fc_community_can_view(p_user_id bigint, p_post_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.community_posts p
         CROSS JOIN LATERAL public.fc_community_member(p_user_id) m
         WHERE p.id = p_post_id AND NOT p.is_deleted
           AND (p.author_id = m.user_id
                OR ((m.is_admin_super OR (m.is_admin AND m.company_id = p.company_id))
                    -- Privado: quem modera só vê depois de uma denúncia da postagem ou de um comentário dela.
                    AND (p.audience <> 'PRIVATE'
                         OR EXISTS (SELECT 1 FROM public.content_reports r WHERE r.community_post_id = p.id)))
                OR ((p.audience = 'ALL'
                     OR (p.audience = 'COMPANY' AND p.company_id = m.company_id)
                     OR (p.audience = 'TEAM' AND p.team_id = m.team_id AND NOT (m.user_id = ANY (p.hidden_user_ids)))
                     OR (p.audience IN ('GROUP', 'PRIVATE') AND m.user_id = ANY (p.visible_user_ids)))
                    AND NOT public.fc_community_is_blocked(m.user_id, p.author_id))));
$$;

CREATE OR REPLACE FUNCTION public.fn_community_feed(p_scope text DEFAULT 'all', p_author_id bigint DEFAULT NULL, p_before_id bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_pinned jsonb := '[]';
    v_posts  jsonb;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF p_scope IS NULL OR p_scope NOT IN ('all', 'company', 'team') THEN
        RAISE EXCEPTION 'Filtro inválido.' USING ERRCODE = '22023';
    END IF;

    IF p_before_id IS NULL AND p_author_id IS NULL THEN
        SELECT COALESCE(jsonb_agg(public.fc_community_post_json(v_me.user_id, s.id) ORDER BY s.id DESC), '[]') INTO v_pinned
          FROM (SELECT p.id FROM public.community_posts p
                 WHERE p.is_pinned AND NOT p.is_deleted
                   AND (p_scope = 'all' OR (p_scope = 'company' AND p.company_id = v_me.company_id)
                        OR (p_scope = 'team' AND p.team_id = v_me.team_id))
                   AND public.fc_community_can_view(v_me.user_id, p.id)
                 ORDER BY p.id DESC LIMIT 20) s;
    END IF;

    SELECT COALESCE(jsonb_agg(public.fc_community_post_json(v_me.user_id, s.id) ORDER BY s.id DESC), '[]') INTO v_posts
      FROM (SELECT p.id FROM public.community_posts p
             WHERE NOT p.is_deleted
               AND (p_before_id IS NULL OR p.id < p_before_id)
               AND (p_author_id IS NULL OR p.author_id = p_author_id)
               AND (p_author_id IS NOT NULL OR NOT p.is_pinned)
               AND (p_scope = 'all' OR (p_scope = 'company' AND p.company_id = v_me.company_id)
                    OR (p_scope = 'team' AND p.team_id = v_me.team_id))
               -- Só adianta o descarte; quem decide é fc_community_can_view.
               AND (p.audience = 'ALL' OR p.company_id = v_me.company_id OR p.team_id = v_me.team_id
                    OR p.author_id = v_me.user_id OR v_me.is_admin_super
                    OR (p.audience IN ('GROUP', 'PRIVATE') AND v_me.user_id = ANY (p.visible_user_ids)))
               -- Denunciada, abre pelo aviso da denúncia: não entra no feed de quem modera.
               AND (p.audience <> 'PRIVATE' OR p.author_id = v_me.user_id OR v_me.user_id = ANY (p.visible_user_ids))
               AND public.fc_community_can_view(v_me.user_id, p.id)
             ORDER BY p.id DESC LIMIT 20) s;
    RETURN jsonb_build_object('pinned', v_pinned, 'posts', v_posts);
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_people(p_query text, p_audience text, p_post_id bigint,
                                                      p_visible_user_ids bigint[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me    record;
    v_query text := lower(extensions.unaccent(COALESCE(btrim(p_query), '')));
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF p_post_id IS NOT NULL AND NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Postagem não disponível.' USING ERRCODE = '42501';
    END IF;
    RETURN (
        SELECT COALESCE(jsonb_agg(public.fc_community_person_json(s.id) ORDER BY s.name, s.id), '[]')
          FROM (SELECT u.id, COALESCE(u.name_short, u.name_full) AS name
                  FROM public.users u
                 CROSS JOIN LATERAL public.fc_community_member(u.id) m
                 WHERE u.status_id = 2 AND u.id <> v_me.user_id
                   AND (v_query = '' OR position(v_query IN lower(extensions.unaccent(concat_ws(' ', u.name_short, u.name_full)))) > 0)
                   AND NOT public.fc_community_is_blocked(v_me.user_id, u.id)
                   AND CASE WHEN p_post_id IS NOT NULL THEN public.fc_community_can_view(u.id, p_post_id)
                            WHEN p_audience = 'ALL' THEN true
                            WHEN p_audience = 'COMPANY' THEN m.company_id = v_me.company_id
                            WHEN p_audience = 'TEAM' THEN m.team_id = v_me.team_id
                            WHEN p_audience IN ('GROUP', 'PRIVATE') THEN u.id = ANY (COALESCE(p_visible_user_ids, '{}'))
                            ELSE false END
                 ORDER BY 2, 1 LIMIT 8) s);
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_create(p_client_uuid uuid, p_kind text, p_audience text, p_body text,
                                                           p_photos text[], p_praised_user_id bigint, p_mention_ids bigint[],
                                                           p_hidden_user_ids bigint[] DEFAULT '{}', p_visible_user_ids bigint[] DEFAULT '{}')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_id     bigint;
    v_body   text := COALESCE(btrim(p_body), '');
    v_photos text[] := COALESCE(p_photos, '{}');
    v_photo  text;
    v_hidden bigint[] := COALESCE(p_hidden_user_ids, '{}');
    v_visible bigint[];
    v_told   bigint[];
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);

    -- Reenvio do mesmo formulário (rede caiu depois de gravar): devolve a que já existe.
    SELECT p.id INTO v_id FROM public.community_posts p WHERE p.client_uuid = p_client_uuid AND p.author_id = v_me.user_id;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    IF p_client_uuid IS NULL OR COALESCE(p_kind, '') NOT IN ('POST', 'PRAISE') OR COALESCE(p_audience, '') NOT IN ('ALL', 'COMPANY', 'TEAM', 'GROUP', 'PRIVATE') THEN
        RAISE EXCEPTION 'Postagem inválida.' USING ERRCODE = '22023';
    END IF;
    IF v_body = '' AND cardinality(v_photos) = 0 THEN
        RAISE EXCEPTION 'Escreva algo ou adicione uma foto.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_body) > 3000 THEN
        RAISE EXCEPTION 'O texto pode ter até 3.000 caracteres.' USING ERRCODE = '22023';
    END IF;
    IF cardinality(v_photos) > 4 THEN
        RAISE EXCEPTION 'Adicione até 4 fotos.' USING ERRCODE = '22023';
    END IF;
    IF cardinality(v_hidden) > 0 AND p_audience <> 'TEAM' THEN
        RAISE EXCEPTION 'Só dá para desmarcar pessoas em postagem da equipe.' USING ERRCODE = '22023';
    END IF;
    IF cardinality(COALESCE(p_visible_user_ids, '{}')) > 0 AND p_audience NOT IN ('GROUP', 'PRIVATE') THEN
        RAISE EXCEPTION 'Só dá para escolher pessoas em postagem privada ou para um grupo.' USING ERRCODE = '22023';
    END IF;
    v_visible := ARRAY(SELECT x.id FROM public.fc_community_valid_people(v_me.user_id, p_visible_user_ids) AS x(id) ORDER BY x.id);
    IF p_audience = 'GROUP' AND cardinality(v_visible) = 0 THEN
        RAISE EXCEPTION 'Escolha pelo menos uma pessoa do grupo.' USING ERRCODE = '22023';
    END IF;
    IF p_audience = 'PRIVATE' AND cardinality(v_visible) = 0 THEN
        RAISE EXCEPTION 'Escolha pelo menos uma pessoa.' USING ERRCODE = '22023';
    END IF;
    IF p_audience = 'PRIVATE' AND cardinality(v_visible) > 200 THEN
        RAISE EXCEPTION 'Escolha até 200 pessoas.' USING ERRCODE = '22023';
    END IF;
    IF p_audience = 'TEAM' AND v_me.team_id IS NULL THEN
        RAISE EXCEPTION 'Você não está em uma equipe.' USING ERRCODE = '22023';
    END IF;
    IF p_audience = 'COMPANY' AND v_me.company_id IS NULL THEN
        RAISE EXCEPTION 'Seu cadastro não tem empresa.' USING ERRCODE = '22023';
    END IF;
    FOREACH v_photo IN ARRAY v_photos LOOP
        -- Só fotos enviadas pela própria pessoa e ainda não publicadas: reusar o caminho mudaria quem pode vê-la.
        IF v_photo IS NULL
           OR v_photo !~ ('^community/' || v_me.user_id || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$')
           OR EXISTS (SELECT 1 FROM public.community_posts p WHERE p.photos @> ARRAY[v_photo]) THEN
            RAISE EXCEPTION 'Foto inválida. Envie de novo.' USING ERRCODE = '22023';
        END IF;
    END LOOP;
    IF (p_kind = 'PRAISE') <> (p_praised_user_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Escolha quem você quer elogiar.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.community_posts (client_uuid, author_id, company_id, team_id, kind, audience, body, photos, praised_user_id, hidden_user_ids, visible_user_ids)
    VALUES (p_client_uuid, v_me.user_id, v_me.company_id, v_me.team_id, p_kind, p_audience, v_body, v_photos, p_praised_user_id,
            ARRAY(SELECT u.id FROM public.users u WHERE u.id = ANY (v_hidden) AND u.id <> v_me.user_id ORDER BY u.id), v_visible)
    ON CONFLICT (client_uuid) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN -- dois envios ao mesmo tempo
        SELECT p.id INTO v_id FROM public.community_posts p WHERE p.client_uuid = p_client_uuid AND p.author_id = v_me.user_id;
        IF v_id IS NULL THEN
            RAISE EXCEPTION 'Postagem inválida.' USING ERRCODE = '22023';
        END IF;
        RETURN v_id;
    END IF;

    IF p_kind = 'PRAISE' THEN
        IF p_praised_user_id = v_me.user_id
           OR public.fc_community_is_blocked(p_praised_user_id, v_me.user_id)
           OR NOT public.fc_community_can_view(p_praised_user_id, v_id) THEN
            RAISE EXCEPTION 'Essa pessoa não pode receber o elogio nesta postagem.' USING ERRCODE = '22023';
        END IF;
        PERFORM public.fc_community_notify(p_praised_user_id, v_me.user_id, 'community_praise', 'Você recebeu um elogio',
                                           'elogiou você na Comunidade.', v_id);
    END IF;
    v_told := public.fc_community_save_mentions(v_id, NULL, v_me.user_id, p_mention_ids, p_praised_user_id);
    IF p_audience = 'PRIVATE' THEN -- menção e elogio já avisaram
        PERFORM public.fc_community_notify(x.id, v_me.user_id, 'community_private', 'Postagem privada', 'enviou uma postagem privada para você.', v_id)
           FROM unnest(v_visible) AS x(id) WHERE NOT (x.id = ANY (v_told)) AND x.id IS DISTINCT FROM p_praised_user_id;
    END IF;
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_community_post_json(p_user_id bigint, p_post_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'audience', p.audience, 'body', p.body, 'photos', to_jsonb(p.photos),
        'author', public.fc_community_person_json(p.author_id),
        'praised', public.fc_community_person_json(p.praised_user_id),
        'mentions', public.fc_community_mentions_json(p.id, NULL),
        'reactions', (SELECT jsonb_build_object('CLAP', count(*) FILTER (WHERE r.reaction = 'CLAP'),
                                                'LOVE', count(*) FILTER (WHERE r.reaction = 'LOVE'),
                                                'IDEA', count(*) FILTER (WHERE r.reaction = 'IDEA'))
                        FROM public.community_reactions r WHERE r.post_id = p.id),
        'my_reaction', (SELECT r.reaction FROM public.community_reactions r WHERE r.post_id = p.id AND r.user_id = p_user_id),
        'comments_count', (SELECT count(*) FROM public.community_comments c
                            WHERE c.post_id = p.id AND NOT c.is_deleted AND public.fc_community_can_view_comment(p_user_id, c.id)),
        'is_pinned', p.is_pinned, 'created_at', p.created_at, 'edited_at', p.edited_at,
        'can_edit', p.author_id = p_user_id,
        'can_delete', p.author_id = p_user_id OR public.fc_community_can_moderate(p_user_id, p.company_id),
        -- Postagem para todos: só o super (empresa nula não casa com a de ninguém).
        'can_pin', p.audience <> 'PRIVATE' AND public.fc_community_can_moderate(p_user_id, CASE WHEN p.audience <> 'ALL' THEN p.company_id END),
        'unit_img_file_path', un.img_file_path, 'unit_img_file_name', un.img_file_name)
      FROM public.community_posts p
      -- Só quando o texto abre com a unidade: sem ela (cliente não autorizado), a foto também não sai.
      LEFT JOIN LATERAL (
          SELECT u.img_file_path, u.img_file_name
            FROM public.marketing_posts m
            JOIN public.orders_visits_assets a ON a.id = m.ova_id
            JOIN public.units u ON u.id = a.before_unit_id
           WHERE m.channel = 'community' AND m.published_url = '/community/post/' || p.id AND NOT m.is_deleted
             AND p.body LIKE 'Unidade: %'
           ORDER BY m.id DESC LIMIT 1) un ON true
     WHERE p.id = p_post_id;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_pin(p_post_id bigint, p_pinned boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    UPDATE public.community_posts p SET is_pinned = COALESCE(p_pinned, false)
     WHERE p.id = p_post_id AND NOT p.is_deleted AND p.audience <> 'PRIVATE'
       AND public.fc_community_can_moderate(v_me.user_id, CASE WHEN p.audience <> 'ALL' THEN p.company_id END);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sem permissão para fixar esta postagem.' USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_delete(p_post_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    UPDATE public.community_posts p
       SET is_deleted = true, is_pinned = false, deleted_user_id = v_me.user_id
     WHERE p.id = p_post_id AND NOT p.is_deleted
       AND (p.author_id = v_me.user_id OR (public.fc_community_can_moderate(v_me.user_id, p.company_id)
                AND (p.audience <> 'PRIVATE' OR public.fc_community_can_view(v_me.user_id, p.id))));
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Postagem não disponível.' USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_comment_delete(p_comment_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    UPDATE public.community_comments c
       SET is_deleted = true, deleted_user_id = v_me.user_id
      FROM public.community_posts p
     WHERE c.id = p_comment_id AND p.id = c.post_id AND NOT c.is_deleted
       AND (c.author_id = v_me.user_id
            OR ((public.fc_community_can_moderate(v_me.user_id, c.company_id)
                 OR public.fc_community_can_moderate(v_me.user_id, p.company_id))
                AND (p.audience <> 'PRIVATE' OR public.fc_community_can_view(v_me.user_id, p.id))));
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Comentário não disponível.' USING ERRCODE = '42501';
    END IF;
END;
$$;

COMMIT;
