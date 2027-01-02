-- ============================================================================
-- Migration: 20261308_community.sql
-- Depende de: 20261208 (cfg_companies_jobs), 20261304 (content_reports)
-- Spec: docs/superpowers/specs/2027-01-01-community-design.md
--
-- Comunidade: rede social interna do SIGES.
--   1. Permissão `community` em cfg_routes (nenhum perfil marcado: liberar em Ajustes)
--   2. Tabelas community_*, fechadas ao app (RLS sem política e sem GRANT)
--   3. Funções internas (fc_community_*), que o app não chama
--   4. Funções do app (fn_community_*): conferem acesso, público e bloqueio
--   5. content_reports passa a aceitar publicação, comentário e pessoa
--
-- Quem vê é decidido num lugar só: fc_community_can_view.
--
-- Aplicar manualmente no SQL Editor e reiniciar o container rest. Idempotente.
-- Aplicar ANTES de publicar o Worker r2-files e o app com a Comunidade.
-- ATENÇÃO: se reaplicar este arquivo, reaplique logo em seguida, nesta ordem: 20261311, 20261314, 20261316 e 20261317.
-- Ele traz de volta funções antigas: quem foi desmarcado volta a ver a publicação da equipe, os grupos
-- param de funcionar e fn_community_people fica duplicada ("Could not choose the best candidate function").
-- Reverter: 20261308_community_DOWN.sql · Teste: 20261308_community_TESTE.sql
--
-- Para consultar as denúncias:
--   SELECT r.created_at, q.name_short AS quem, a.name_short AS autor, r.source, r.reason, r.content, r.comments
--     FROM public.content_reports r
--     LEFT JOIN public.users q ON q.id = r.reporter_id
--     LEFT JOIN public.users a ON a.id = r.author_id
--    WHERE r.source IN ('POST', 'COMMENT', 'USER') ORDER BY r.created_at DESC;
-- ============================================================================

BEGIN;

-- ── 1) Permissão ────────────────────────────────────────────────────────────
-- Nasce com is_visible_to_admin = false (só o Super Admin dá o acesso); a 20261315 libera ao administrador
-- da empresa. DO NOTHING: reaplicar este arquivo não desfaz a 20261315.
INSERT INTO public.cfg_routes (route_key, route_path, description, icon, order_index, is_available, is_visible_to_admin)
VALUES ('community', '/community', 'Comunidade', 'diversity_3', 50, true, false)
ON CONFLICT (route_key) DO NOTHING;

-- ── 2) Tabelas ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.community_posts (
    id              bigserial PRIMARY KEY,
    client_uuid     uuid NOT NULL UNIQUE,
    author_id       bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    company_id      bigint,
    team_id         bigint,
    kind            text NOT NULL DEFAULT 'POST' CHECK (kind IN ('POST', 'PRAISE')),
    audience        text NOT NULL DEFAULT 'COMPANY' CHECK (audience IN ('ALL', 'COMPANY', 'TEAM')),
    body            text NOT NULL DEFAULT '' CHECK (char_length(body) <= 3000),
    photos          text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 4),
    praised_user_id bigint REFERENCES public.users (id) ON DELETE SET NULL,
    is_pinned       boolean NOT NULL DEFAULT false,
    is_deleted      boolean NOT NULL DEFAULT false,
    deleted_user_id bigint,
    created_at      timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    edited_at       timestamp,
    CHECK (audience <> 'COMPANY' OR company_id IS NOT NULL),
    CHECK (audience <> 'TEAM' OR team_id IS NOT NULL)
);
COMMENT ON TABLE public.community_posts IS
    'Publicações da Comunidade. company_id e team_id são os do autor ao publicar. photos: caminhos no bucket privado.';
CREATE INDEX IF NOT EXISTS idx_community_posts_company ON public.community_posts (company_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_team ON public.community_posts (team_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_author ON public.community_posts (author_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_photos ON public.community_posts USING gin (photos);

CREATE TABLE IF NOT EXISTS public.community_comments (
    id              bigserial PRIMARY KEY,
    post_id         bigint NOT NULL REFERENCES public.community_posts (id) ON DELETE CASCADE,
    author_id       bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    company_id      bigint,
    body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
    is_deleted      boolean NOT NULL DEFAULT false,
    deleted_user_id bigint,
    created_at      timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    edited_at       timestamp
);
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments (post_id, id);
CREATE INDEX IF NOT EXISTS idx_community_comments_author ON public.community_comments (author_id);

CREATE TABLE IF NOT EXISTS public.community_reactions (
    post_id    bigint NOT NULL REFERENCES public.community_posts (id) ON DELETE CASCADE,
    user_id    bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    reaction   text NOT NULL CHECK (reaction IN ('CLAP', 'LOVE', 'IDEA')),
    created_at timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_mentions (
    id         bigserial PRIMARY KEY,
    post_id    bigint NOT NULL REFERENCES public.community_posts (id) ON DELETE CASCADE,
    comment_id bigint REFERENCES public.community_comments (id) ON DELETE CASCADE,
    user_id    bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_mentions_target
    ON public.community_mentions (post_id, COALESCE(comment_id, 0), user_id);

CREATE TABLE IF NOT EXISTS public.community_blocks (
    blocker_id bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    blocked_id bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    created_at timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_community_blocks_blocked ON public.community_blocks (blocked_id);

CREATE TABLE IF NOT EXISTS public.community_rules_acceptances (
    user_id     bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
    version     integer NOT NULL,
    accepted_at timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    PRIMARY KEY (user_id, version)
);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['community_posts', 'community_comments', 'community_reactions',
                             'community_mentions', 'community_blocks', 'community_rules_acceptances'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.community_posts_id_seq, public.community_comments_id_seq, public.community_mentions_id_seq
    FROM PUBLIC, anon, authenticated;

-- ── Denúncias: novos tipos ──────────────────────────────────────────────────
ALTER TABLE public.content_reports
    ADD COLUMN IF NOT EXISTS community_post_id bigint REFERENCES public.community_posts (id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS community_comment_id bigint REFERENCES public.community_comments (id) ON DELETE SET NULL;
ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_source_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_source_check
    CHECK (source IN ('CHAT', 'AI', 'POST', 'COMMENT', 'USER'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_community_post
    ON public.content_reports (reporter_id, community_post_id) WHERE source = 'POST';
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_community_comment
    ON public.content_reports (reporter_id, community_comment_id) WHERE source = 'COMMENT';
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_reports_user
    ON public.content_reports (reporter_id, author_id) WHERE source = 'USER';

-- ── 3) Funções internas ─────────────────────────────────────────────────────

-- Mudou o texto das regras no app? Aumente o número: o aceite é pedido de novo.
CREATE OR REPLACE FUNCTION public.fc_community_rules_version() RETURNS integer
LANGUAGE sql IMMUTABLE AS $$ SELECT 1 $$;

-- A pessoa, se ela tem acesso à Comunidade: ativa e com a permissão no perfil, ou super.
CREATE OR REPLACE FUNCTION public.fc_community_member(p_user_id bigint)
RETURNS TABLE (user_id bigint, company_id bigint, team_id bigint, is_admin boolean, is_admin_super boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT u.id, COALESCE(t.company_id, u.company_id), u.team_id,
           COALESCE(u.is_admin, false), COALESCE(u.is_admin_super, false)
      FROM public.users u
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
     WHERE u.id = p_user_id
       AND u.status_id = 2
       AND (COALESCE(u.is_admin_super, false)
            OR EXISTS (SELECT 1 FROM public.cfg_profiles_access pa
                         JOIN public.cfg_routes r ON r.id = pa.route_id
                        WHERE pa.profile_id = u.profile_id AND pa.can_view
                          AND r.route_key = 'community' AND r.is_available));
$$;

-- Quem está logado; recusa quem não tem acesso. Para escrever, exige o aceite das regras.
CREATE OR REPLACE FUNCTION public.fc_community_me(p_write boolean DEFAULT false)
RETURNS TABLE (user_id bigint, company_id bigint, team_id bigint, is_admin boolean, is_admin_super boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT m.* INTO v_me
      FROM (SELECT u.id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1) u
     CROSS JOIN LATERAL public.fc_community_member(u.id) m;
    IF v_me.user_id IS NULL THEN
        RAISE EXCEPTION 'Seu perfil não tem acesso à Comunidade.' USING ERRCODE = '42501';
    END IF;
    IF p_write AND NOT EXISTS (SELECT 1 FROM public.community_rules_acceptances a
                                WHERE a.user_id = v_me.user_id AND a.version = public.fc_community_rules_version()) THEN
        RAISE EXCEPTION 'Aceite as regras da Comunidade para participar.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY SELECT v_me.user_id, v_me.company_id, v_me.team_id, v_me.is_admin, v_me.is_admin_super;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_community_is_blocked(p_a bigint, p_b bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM public.community_blocks b
                    WHERE (b.blocker_id = p_a AND b.blocked_id = p_b) OR (b.blocker_id = p_b AND b.blocked_id = p_a));
$$;

-- Super modera tudo; administrador, o conteúdo da própria empresa.
CREATE OR REPLACE FUNCTION public.fc_community_can_moderate(p_user_id bigint, p_company_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM public.fc_community_member(p_user_id) m
                    WHERE m.is_admin_super OR (m.is_admin AND m.company_id = p_company_id));
$$;

-- ÚNICO teste de quem vê a publicação. O bloqueio não vale para quem a modera.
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
                     OR (p.audience = 'TEAM' AND p.team_id = m.team_id))
                    AND NOT public.fc_community_is_blocked(m.user_id, p.author_id))));
$$;

-- Comentário visível: publicação visível e autor não bloqueado (salvo para quem modera).
CREATE OR REPLACE FUNCTION public.fc_community_can_view_comment(p_user_id bigint, p_comment_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.community_comments c JOIN public.community_posts p ON p.id = c.post_id
         WHERE c.id = p_comment_id AND NOT c.is_deleted
           AND public.fc_community_can_view(p_user_id, c.post_id)
           AND (NOT public.fc_community_is_blocked(p_user_id, c.author_id)
                OR public.fc_community_can_moderate(p_user_id, c.company_id)
                OR public.fc_community_can_moderate(p_user_id, p.company_id)));
$$;

CREATE OR REPLACE FUNCTION public.fc_community_person_json(p_user_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object('id', u.id, 'name', COALESCE(NULLIF(btrim(u.name_short), ''), u.name_full, 'Usuário'),
                              'img_file_path', u.img_file_path, 'img_file_name', u.img_file_name,
                              'job_name', j.description, 'team_name', t.description, 'company_name', c.description)
      FROM public.users u
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
      LEFT JOIN public.cfg_companies c ON c.id = COALESCE(t.company_id, u.company_id)
      LEFT JOIN public.cfg_companies_jobs j ON j.id = u.company_job_id
     WHERE u.id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION public.fc_community_mentions_json(p_post_id bigint, p_comment_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'name', COALESCE(NULLIF(btrim(u.name_short), ''), u.name_full, 'Usuário'))
                              ORDER BY x.id), '[]'::jsonb)
      FROM public.community_mentions x JOIN public.users u ON u.id = x.user_id
     WHERE x.post_id = p_post_id AND x.comment_id IS NOT DISTINCT FROM p_comment_id;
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
        -- Publicação para todos: só o super (empresa nula não casa com a de ninguém).
        'can_pin', public.fc_community_can_moderate(p_user_id, CASE WHEN p.audience <> 'ALL' THEN p.company_id END))
      FROM public.community_posts p WHERE p.id = p_post_id;
$$;

-- Aviso no sininho. user_to_whatsapp fica nulo e o texto publicado não vai junto, de propósito:
-- a tabela de notificações ainda pode ser lida por qualquer usuário logado.
CREATE OR REPLACE FUNCTION public.fc_community_notify(p_to bigint, p_from bigint, p_type text, p_title text, p_action text, p_post_id bigint)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO public.users_notifications
           (user_id_to, user_id_from, user_from_name_short, title, body, type, table_id, company_id, is_read, created_at)
    SELECT m.user_id, f.id, f.name_short, p_title, COALESCE(f.name_short, 'Alguém') || ' ' || p_action, p_type, p_post_id,
           m.company_id, false, timezone('America/Sao_Paulo', now())
      FROM public.fc_community_member(p_to) m
      JOIN public.users f ON f.id = p_from
     WHERE p_to <> p_from
       AND NOT public.fc_community_is_blocked(p_to, p_from)
       AND public.fc_community_can_view(p_to, p_post_id);
$$;

-- Grava as menções válidas (quem pode ver, sem bloqueio, nunca o autor), tira as que saíram e avisa só as
-- novas, menos p_skip (já avisado por outro motivo). Devolve quem é menção nova.
CREATE OR REPLACE FUNCTION public.fc_community_save_mentions(p_post_id bigint, p_comment_id bigint, p_author_id bigint,
                                                             p_ids bigint[], p_skip bigint DEFAULT NULL)
RETURNS bigint[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_new bigint[];
BEGIN
    IF cardinality(p_ids) > 20 THEN
        RAISE EXCEPTION 'Mencione até 20 pessoas.' USING ERRCODE = '22023';
    END IF;
    DELETE FROM public.community_mentions x
     WHERE x.post_id = p_post_id AND x.comment_id IS NOT DISTINCT FROM p_comment_id
       AND NOT (x.user_id = ANY (COALESCE(p_ids, '{}')));
    WITH ins AS (
        INSERT INTO public.community_mentions (post_id, comment_id, user_id)
        SELECT DISTINCT p_post_id, p_comment_id, i.id
          FROM unnest(p_ids) AS i(id)
         WHERE i.id <> p_author_id
           AND public.fc_community_can_view(i.id, p_post_id)
           AND NOT public.fc_community_is_blocked(i.id, p_author_id)
        ON CONFLICT DO NOTHING
        RETURNING user_id)
    SELECT COALESCE(array_agg(user_id), '{}') INTO v_new FROM ins;
    PERFORM public.fc_community_notify(i.id, p_author_id, 'community_mention', 'Você foi mencionado',
                CASE WHEN p_comment_id IS NULL THEN 'mencionou você em uma publicação.' ELSE 'mencionou você em um comentário.' END, p_post_id)
       FROM unnest(v_new) AS i(id) WHERE i.id IS DISTINCT FROM p_skip;
    RETURN v_new;
END;
$$;

-- ── 4) Funções do app ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.fn_community_rules_status() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM public.fc_community_me() m JOIN public.community_rules_acceptances a
                       ON a.user_id = m.user_id AND a.version = public.fc_community_rules_version());
$$;

CREATE OR REPLACE FUNCTION public.fn_community_rules_accept() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO public.community_rules_acceptances (user_id, version)
    SELECT m.user_id, public.fc_community_rules_version() FROM public.fc_community_me() m
    ON CONFLICT DO NOTHING;
$$;

-- p_scope: all = tudo que posso ver; company/team = publicado por alguém da minha empresa/equipe.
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
                    OR p.author_id = v_me.user_id OR v_me.is_admin_super)
               AND public.fc_community_can_view(v_me.user_id, p.id)
             ORDER BY p.id DESC LIMIT 20) s;
    RETURN jsonb_build_object('pinned', v_pinned, 'posts', v_posts);
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_get(p_post_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT public.fc_community_post_json(m.user_id, p_post_id)
      FROM public.fc_community_me() m WHERE public.fc_community_can_view(m.user_id, p_post_id);
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_create(p_client_uuid uuid, p_kind text, p_audience text, p_body text,
                                                           p_photos text[], p_praised_user_id bigint, p_mention_ids bigint[])
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_id     bigint;
    v_body   text := COALESCE(btrim(p_body), '');
    v_photos text[] := COALESCE(p_photos, '{}');
    v_photo  text;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);

    -- Reenvio do mesmo formulário (rede caiu depois de gravar): devolve a que já existe.
    SELECT p.id INTO v_id FROM public.community_posts p WHERE p.client_uuid = p_client_uuid AND p.author_id = v_me.user_id;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    IF p_client_uuid IS NULL OR COALESCE(p_kind, '') NOT IN ('POST', 'PRAISE') OR COALESCE(p_audience, '') NOT IN ('ALL', 'COMPANY', 'TEAM') THEN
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

    INSERT INTO public.community_posts (client_uuid, author_id, company_id, team_id, kind, audience, body, photos, praised_user_id)
    VALUES (p_client_uuid, v_me.user_id, v_me.company_id, v_me.team_id, p_kind, p_audience, v_body, v_photos, p_praised_user_id)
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

CREATE OR REPLACE FUNCTION public.fn_community_post_update(p_post_id bigint, p_body text, p_mention_ids bigint[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me   record;
    v_post public.community_posts%ROWTYPE;
    v_body text := COALESCE(btrim(p_body), '');
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);
    SELECT * INTO v_post FROM public.community_posts p
     WHERE p.id = p_post_id AND p.author_id = v_me.user_id AND NOT p.is_deleted FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    IF v_body = '' AND cardinality(v_post.photos) = 0 THEN
        RAISE EXCEPTION 'Escreva algo ou adicione uma foto.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_body) > 3000 THEN
        RAISE EXCEPTION 'O texto pode ter até 3.000 caracteres.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.community_posts SET body = v_body, edited_at = timezone('America/Sao_Paulo', now()) WHERE id = p_post_id;
    PERFORM public.fc_community_save_mentions(p_post_id, NULL, v_me.user_id, p_mention_ids, v_post.praised_user_id);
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
       AND (p.author_id = v_me.user_id OR public.fc_community_can_moderate(v_me.user_id, p.company_id));
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_post_pin(p_post_id bigint, p_pinned boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    UPDATE public.community_posts p SET is_pinned = COALESCE(p_pinned, false)
     WHERE p.id = p_post_id AND NOT p.is_deleted
       AND public.fc_community_can_moderate(v_me.user_id, CASE WHEN p.audience <> 'ALL' THEN p.company_id END);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sem permissão para fixar esta publicação.' USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_react(p_post_id bigint, p_reaction text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);
    IF NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    IF p_reaction IS NULL THEN
        DELETE FROM public.community_reactions r WHERE r.post_id = p_post_id AND r.user_id = v_me.user_id;
        RETURN;
    END IF;
    IF p_reaction NOT IN ('CLAP', 'LOVE', 'IDEA') THEN
        RAISE EXCEPTION 'Reação inválida.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.community_reactions (post_id, user_id, reaction) VALUES (p_post_id, v_me.user_id, p_reaction)
    ON CONFLICT (post_id, user_id) DO UPDATE SET reaction = EXCLUDED.reaction;
END;
$$;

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
                   'id', c.id, 'post_id', c.post_id, 'body', c.body, 'author', public.fc_community_person_json(c.author_id),
                   'mentions', public.fc_community_mentions_json(c.post_id, c.id),
                   'created_at', c.created_at, 'edited_at', c.edited_at,
                   'can_edit', c.author_id = v_me.user_id,
                   'can_delete', c.author_id = v_me.user_id OR public.fc_community_can_moderate(v_me.user_id, c.company_id)
                                 OR public.fc_community_can_moderate(v_me.user_id, p.company_id)) ORDER BY c.id), '[]')
          FROM public.community_comments c JOIN public.community_posts p ON p.id = c.post_id
         WHERE c.post_id = p_post_id AND NOT c.is_deleted AND public.fc_community_can_view_comment(v_me.user_id, c.id));
END;
$$;

-- p_comment_id nulo = comentário novo.
CREATE OR REPLACE FUNCTION public.fn_community_comment_save(p_comment_id bigint, p_post_id bigint, p_body text, p_mention_ids bigint[])
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_id     bigint;
    v_author bigint;
    v_new    bigint[];
    v_body   text := COALESCE(btrim(p_body), '');
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);
    IF NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    IF v_body = '' THEN
        RAISE EXCEPTION 'Escreva o comentário.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_body) > 1000 THEN
        RAISE EXCEPTION 'O comentário pode ter até 1.000 caracteres.' USING ERRCODE = '22023';
    END IF;

    IF p_comment_id IS NULL THEN
        INSERT INTO public.community_comments (post_id, author_id, company_id, body)
        VALUES (p_post_id, v_me.user_id, v_me.company_id, v_body) RETURNING id INTO v_id;
    ELSE
        UPDATE public.community_comments c SET body = v_body, edited_at = timezone('America/Sao_Paulo', now())
         WHERE c.id = p_comment_id AND c.post_id = p_post_id AND c.author_id = v_me.user_id AND NOT c.is_deleted
        RETURNING c.id INTO v_id;
        IF v_id IS NULL THEN
            RAISE EXCEPTION 'Comentário não disponível.' USING ERRCODE = '42501';
        END IF;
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
            OR public.fc_community_can_moderate(v_me.user_id, c.company_id)
            OR public.fc_community_can_moderate(v_me.user_id, p.company_id));
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Comentário não disponível.' USING ERRCODE = '42501';
    END IF;
END;
$$;

-- Sugestões do @ e do elogio. Com p_post_id, quem vê a publicação; sem ele, quem veria com p_audience.
CREATE OR REPLACE FUNCTION public.fn_community_people(p_query text, p_audience text, p_post_id bigint) RETURNS jsonb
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
                            ELSE false END
                 ORDER BY 2, 1 LIMIT 8) s);
END;
$$;

-- Mesma empresa, ou quem tem publicação ou comentário que eu posso ver. NULL = não disponível.
CREATE OR REPLACE FUNCTION public.fn_community_profile(p_user_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me      record;
    v_company bigint;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    SELECT m.company_id INTO v_company FROM public.fc_community_member(p_user_id) m;
    IF p_user_id IS DISTINCT FROM v_me.user_id
       AND NOT public.fc_community_can_moderate(v_me.user_id, v_company)
       AND (public.fc_community_is_blocked(v_me.user_id, p_user_id)
            OR NOT (COALESCE(v_company = v_me.company_id, false)
                    OR EXISTS (SELECT 1 FROM public.community_posts p
                                WHERE p.author_id = p_user_id AND public.fc_community_can_view(v_me.user_id, p.id))
                    OR EXISTS (SELECT 1 FROM public.community_comments c
                                WHERE c.author_id = p_user_id AND public.fc_community_can_view_comment(v_me.user_id, c.id)))) THEN
        RETURN NULL;
    END IF;
    RETURN (
        SELECT jsonb_build_object('person', public.fc_community_person_json(u.id), 'badges', (
                   SELECT COALESCE(jsonb_agg(jsonb_build_object('code', b.badge_code, 'name', b.badge_name,
                                                                'year', b.score_year, 'month', b.score_month)
                                             ORDER BY b.score_year DESC, b.score_month DESC, b.id), '[]')
                     FROM public.leader_score_badges b WHERE b.leader_id = u.id))
          FROM public.users u WHERE u.id = p_user_id);
END;
$$;

-- Um alvo só. true = registrada; false = a pessoa já tinha denunciado.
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
        SELECT 'COMMENT', 'um comentário', c.author_id, c.company_id, c.body, c.post_id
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

CREATE OR REPLACE FUNCTION public.fn_community_block(p_user_id bigint, p_blocked boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    IF NOT COALESCE(p_blocked, false) THEN
        DELETE FROM public.community_blocks b WHERE b.blocker_id = v_me.user_id AND b.blocked_id = p_user_id;
        RETURN;
    END IF;
    IF p_user_id = v_me.user_id OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN
        RAISE EXCEPTION 'Não é possível bloquear esta pessoa.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.community_blocks (blocker_id, blocked_id) VALUES (v_me.user_id, p_user_id) ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_community_blocked() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT COALESCE(jsonb_agg(public.fc_community_person_json(b.blocked_id) ORDER BY b.created_at DESC, b.blocked_id), '[]')
      FROM public.fc_community_me() m JOIN public.community_blocks b ON b.blocker_id = m.user_id;
$$;

-- Chamada pelo Worker r2-files, com o token da pessoa, a cada foto. Sem acesso = false.
CREATE OR REPLACE FUNCTION public.fn_community_photo_can_view(p_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM public.community_posts p JOIN public.users u ON u.uuid = auth.uid()
                    WHERE p.photos @> ARRAY[p_path] AND public.fc_community_can_view(u.id, p.id));
$$;

-- ── Permissões: fc_ só por dentro; fn_ para quem está logado ────────────────
DO $$
DECLARE f record;
BEGIN
    FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%') LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
        IF f.proname LIKE 'fn\_%' THEN
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
        END IF;
    END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
