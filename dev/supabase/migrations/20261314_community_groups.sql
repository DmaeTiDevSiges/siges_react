-- ============================================================================
-- Migration: 20261314_community_groups.sql
-- Depende de: 20261311 (desmarcar integrantes da equipe)
-- Spec: docs/superpowers/specs/2027-01-01-community-design.md
--
-- Grupos de pessoas para escolher quem vê a publicação.
--   1. community_groups e community_group_members: particulares de quem criou
--   2. community_posts: público GROUP e visible_user_ids, a lista de quem vê, copiada ao publicar.
--      Mudar ou excluir o grupo não muda quem vê o que já foi publicado.
--   3. fc_community_can_view (único teste de quem vê), feed, sugestões de pessoas e publicar
--   4. fn_community_groups, fn_community_group_save e fn_community_group_delete
-- O app recebe só "GROUP" na publicação: nem o nome do grupo nem a lista.
-- Autor, administrador da empresa do autor e Super Admin continuam vendo. O app antigo continua funcionando.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar a versão do app com grupos.
-- Reverter: 20261314_community_groups_DOWN.sql · Teste: 20261314_community_groups_TESTE.sql
-- ============================================================================

BEGIN;

-- ── 1) Grupos ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.community_groups (
    id         bigserial PRIMARY KEY,
    owner_id   bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
    created_at timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now())
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_groups_owner_name ON public.community_groups (owner_id, lower(name));
COMMENT ON TABLE public.community_groups IS 'Grupos da Comunidade para escolher quem vê a publicação. Só quem criou vê o grupo.';

CREATE TABLE IF NOT EXISTS public.community_group_members (
    group_id bigint NOT NULL REFERENCES public.community_groups (id) ON DELETE CASCADE,
    user_id  bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_group_members_user ON public.community_group_members (user_id);

ALTER TABLE public.community_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_group_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_groups, public.community_group_members FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.community_groups_id_seq FROM PUBLIC, anon, authenticated;

-- ── 2) Publicação para um grupo ─────────────────────────────────────────────
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS visible_user_ids bigint[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.community_posts.visible_user_ids IS
    'Quem vê uma publicação para grupo (audience GROUP), como estava ao publicar. Vazio nos outros públicos.';
ALTER TABLE public.community_posts DROP CONSTRAINT IF EXISTS community_posts_audience_check;
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_audience_check CHECK (audience IN ('ALL', 'COMPANY', 'TEAM', 'GROUP'));
ALTER TABLE public.community_posts DROP CONSTRAINT IF EXISTS community_posts_group_check;
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_group_check CHECK ((audience = 'GROUP') = (cardinality(visible_user_ids) > 0));

-- ── 3) Quem vê ──────────────────────────────────────────────────────────────

-- Da lista, só quem tem acesso à Comunidade, sem bloqueio comigo e menos eu.
CREATE OR REPLACE FUNCTION public.fc_community_valid_people(p_user_id bigint, p_ids bigint[]) RETURNS SETOF bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT DISTINCT m.user_id
      FROM unnest(p_ids) AS i(id)
     CROSS JOIN LATERAL public.fc_community_member(i.id) m
     WHERE m.user_id <> p_user_id AND NOT public.fc_community_is_blocked(p_user_id, m.user_id);
$$;
REVOKE ALL ON FUNCTION public.fc_community_valid_people(bigint, bigint[]) FROM PUBLIC, anon, authenticated;

-- ÚNICO teste de quem vê a publicação. O bloqueio e as listas não valem para quem a modera.
CREATE OR REPLACE FUNCTION public.fc_community_can_view(p_user_id bigint, p_post_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.community_posts p
         CROSS JOIN LATERAL public.fc_community_member(p_user_id) m
         WHERE p.id = p_post_id AND NOT p.is_deleted
           AND (p.author_id = m.user_id
                OR m.is_admin_super
                OR (m.is_admin AND m.company_id = p.company_id)
                OR ((p.audience = 'ALL'
                     OR (p.audience = 'COMPANY' AND p.company_id = m.company_id)
                     OR (p.audience = 'TEAM' AND p.team_id = m.team_id AND NOT (m.user_id = ANY (p.hidden_user_ids)))
                     OR (p.audience = 'GROUP' AND m.user_id = ANY (p.visible_user_ids)))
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
                    OR (p.audience = 'GROUP' AND v_me.user_id = ANY (p.visible_user_ids)))
               AND public.fc_community_can_view(v_me.user_id, p.id)
             ORDER BY p.id DESC LIMIT 20) s;
    RETURN jsonb_build_object('pinned', v_pinned, 'posts', v_posts);
END;
$$;

-- Sugestões do @ e do elogio. Com GROUP, só as pessoas da lista.
DROP FUNCTION IF EXISTS public.fn_community_people(text, text, bigint);
CREATE OR REPLACE FUNCTION public.fn_community_people(p_query text, p_audience text, p_post_id bigint,
                                                      p_visible_user_ids bigint[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me    record;
    v_query text := lower(extensions.unaccent(COALESCE(btrim(p_query), '')));
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF p_post_id IS NOT NULL AND NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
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
                            WHEN p_audience = 'GROUP' THEN u.id = ANY (COALESCE(p_visible_user_ids, '{}'))
                            ELSE false END
                 ORDER BY 2, 1 LIMIT 8) s);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_people(text, text, bigint, bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_people(text, text, bigint, bigint[]) TO authenticated;

-- Sai a versão sem a lista do grupo: com as duas, a chamada do app ficaria ambígua.
DROP FUNCTION IF EXISTS public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[]);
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
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);

    -- Reenvio do mesmo formulário (rede caiu depois de gravar): devolve a que já existe.
    SELECT p.id INTO v_id FROM public.community_posts p WHERE p.client_uuid = p_client_uuid AND p.author_id = v_me.user_id;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    IF p_client_uuid IS NULL OR COALESCE(p_kind, '') NOT IN ('POST', 'PRAISE') OR COALESCE(p_audience, '') NOT IN ('ALL', 'COMPANY', 'TEAM', 'GROUP') THEN
        RAISE EXCEPTION 'Publicação inválida.' USING ERRCODE = '22023';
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
        RAISE EXCEPTION 'Só dá para desmarcar pessoas em publicação da equipe.' USING ERRCODE = '22023';
    END IF;
    IF cardinality(COALESCE(p_visible_user_ids, '{}')) > 0 AND p_audience <> 'GROUP' THEN
        RAISE EXCEPTION 'Só dá para escolher pessoas em publicação para um grupo.' USING ERRCODE = '22023';
    END IF;
    v_visible := ARRAY(SELECT x.id FROM public.fc_community_valid_people(v_me.user_id, p_visible_user_ids) AS x(id) ORDER BY x.id);
    IF p_audience = 'GROUP' AND cardinality(v_visible) = 0 THEN
        RAISE EXCEPTION 'Escolha pelo menos uma pessoa do grupo.' USING ERRCODE = '22023';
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
            RAISE EXCEPTION 'Publicação inválida.' USING ERRCODE = '22023';
        END IF;
        RETURN v_id;
    END IF;

    IF p_kind = 'PRAISE' THEN
        IF p_praised_user_id = v_me.user_id
           OR public.fc_community_is_blocked(p_praised_user_id, v_me.user_id)
           OR NOT public.fc_community_can_view(p_praised_user_id, v_id) THEN
            RAISE EXCEPTION 'Essa pessoa não pode receber o elogio nesta publicação.' USING ERRCODE = '22023';
        END IF;
        PERFORM public.fc_community_notify(p_praised_user_id, v_me.user_id, 'community_praise', 'Você recebeu um elogio',
                                           'elogiou você na Comunidade.', v_id);
    END IF;
    PERFORM public.fc_community_save_mentions(v_id, NULL, v_me.user_id, p_mention_ids, p_praised_user_id);
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[], bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[], bigint[]) TO authenticated;

-- ── 4) Meus grupos ──────────────────────────────────────────────────────────

-- Quem perdeu o acesso ou tem bloqueio comigo não aparece.
CREATE OR REPLACE FUNCTION public.fn_community_groups() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'people', (
                   SELECT COALESCE(jsonb_agg(public.fc_community_person_json(u.id)
                                             || jsonb_build_object('always_sees', public.fc_community_can_moderate(u.id, v_me.company_id))
                                             ORDER BY COALESCE(u.name_short, u.name_full), u.id), '[]')
                     FROM public.fc_community_valid_people(v_me.user_id,
                              ARRAY(SELECT x.user_id FROM public.community_group_members x WHERE x.group_id = g.id)) AS v(id)
                     JOIN public.users u ON u.id = v.id)) ORDER BY lower(g.name), g.id), '[]')
          FROM public.community_groups g WHERE g.owner_id = v_me.user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_groups() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_groups() TO authenticated;

-- p_group_id nulo = grupo novo. A lista enviada substitui a anterior.
CREATE OR REPLACE FUNCTION public.fn_community_group_save(p_group_id bigint, p_name text, p_user_ids bigint[]) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me   record;
    v_id   bigint;
    v_name text := COALESCE(btrim(p_name), '');
    v_ids  bigint[];
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF char_length(v_name) NOT BETWEEN 1 AND 60 THEN
        RAISE EXCEPTION 'Dê um nome de até 60 caracteres ao grupo.' USING ERRCODE = '22023';
    END IF;
    IF cardinality(p_user_ids) > 200 THEN
        RAISE EXCEPTION 'O grupo pode ter até 200 pessoas.' USING ERRCODE = '22023';
    END IF;
    v_ids := ARRAY(SELECT public.fc_community_valid_people(v_me.user_id, p_user_ids));
    IF cardinality(v_ids) = 0 THEN
        RAISE EXCEPTION 'Escolha pelo menos uma pessoa.' USING ERRCODE = '22023';
    END IF;

    BEGIN
        IF p_group_id IS NULL THEN
            INSERT INTO public.community_groups (owner_id, name) VALUES (v_me.user_id, v_name) RETURNING id INTO v_id;
        ELSE
            UPDATE public.community_groups g SET name = v_name WHERE g.id = p_group_id AND g.owner_id = v_me.user_id RETURNING g.id INTO v_id;
        END IF;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'Você já tem um grupo com esse nome.' USING ERRCODE = '22023';
    END;
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'Grupo não encontrado.' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.community_group_members x WHERE x.group_id = v_id AND NOT (x.user_id = ANY (v_ids));
    INSERT INTO public.community_group_members (group_id, user_id) SELECT v_id, unnest(v_ids) ON CONFLICT DO NOTHING;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_group_save(bigint, text, bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_group_save(bigint, text, bigint[]) TO authenticated;

-- As publicações já feitas para o grupo continuam como estão.
CREATE OR REPLACE FUNCTION public.fn_community_group_delete(p_group_id bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DELETE FROM public.community_groups g USING public.fc_community_me() m WHERE g.id = p_group_id AND g.owner_id = m.user_id;
$$;
REVOKE ALL ON FUNCTION public.fn_community_group_delete(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_group_delete(bigint) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
