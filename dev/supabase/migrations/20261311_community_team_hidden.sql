-- ============================================================================
-- Migration: 20261311_community_team_hidden.sql
-- Depende de: 20261308 (Comunidade)
-- Spec: docs/superpowers/specs/2027-01-01-community-design.md
--
-- Publicação para "Minha equipe": dá para desmarcar integrantes, que não a veem.
--   1. community_posts.hidden_user_ids: quem foi desmarcado
--   2. fc_community_can_view (único teste de quem vê) passa a respeitar a lista
--   3. fn_community_post_create recebe a lista; o app antigo continua funcionando sem ela
--   4. fn_community_team: integrantes da minha equipe para a tela
-- Autor, administrador da empresa e Super Admin continuam vendo.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar a versão do app com essa escolha.
-- Reverter: 20261311_community_team_hidden_DOWN.sql · Teste: 20261311_community_team_hidden_TESTE.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS hidden_user_ids bigint[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.community_posts.hidden_user_ids IS
    'Integrantes que o autor desmarcou numa publicação para a equipe (audience TEAM): não a veem.';

-- ÚNICO teste de quem vê a publicação. O bloqueio e a lista de desmarcados não valem para quem a modera.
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
                     OR (p.audience = 'TEAM' AND p.team_id = m.team_id AND NOT (m.user_id = ANY (p.hidden_user_ids))))
                    AND NOT public.fc_community_is_blocked(m.user_id, p.author_id))));
$$;

-- Sai a versão sem a lista: com as duas, a chamada do app ficaria ambígua.
DROP FUNCTION IF EXISTS public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[]);
CREATE OR REPLACE FUNCTION public.fn_community_post_create(p_client_uuid uuid, p_kind text, p_audience text, p_body text,
                                                           p_photos text[], p_praised_user_id bigint, p_mention_ids bigint[],
                                                           p_hidden_user_ids bigint[] DEFAULT '{}')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_id     bigint;
    v_body   text := COALESCE(btrim(p_body), '');
    v_photos text[] := COALESCE(p_photos, '{}');
    v_photo  text;
    v_hidden bigint[] := COALESCE(p_hidden_user_ids, '{}');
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
    IF cardinality(v_hidden) > 0 AND p_audience <> 'TEAM' THEN
        RAISE EXCEPTION 'Só dá para desmarcar pessoas em publicação da equipe.' USING ERRCODE = '22023';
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

    INSERT INTO public.community_posts (client_uuid, author_id, company_id, team_id, kind, audience, body, photos, praised_user_id, hidden_user_ids)
    VALUES (p_client_uuid, v_me.user_id, v_me.company_id, v_me.team_id, p_kind, p_audience, v_body, v_photos, p_praised_user_id,
            ARRAY(SELECT u.id FROM public.users u WHERE u.id = ANY (v_hidden) AND u.id <> v_me.user_id ORDER BY u.id))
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
REVOKE ALL ON FUNCTION public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_post_create(uuid, text, text, text, text[], bigint, bigint[], bigint[]) TO authenticated;

-- Integrantes da minha equipe com acesso à Comunidade, menos eu e os bloqueios.
CREATE OR REPLACE FUNCTION public.fn_community_team() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me record;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me();
    RETURN (
        SELECT COALESCE(jsonb_agg(public.fc_community_person_json(u.id)
                                  || jsonb_build_object('always_sees', public.fc_community_can_moderate(u.id, v_me.company_id))
                                  ORDER BY COALESCE(u.name_short, u.name_full), u.id), '[]')
          FROM public.users u
         CROSS JOIN LATERAL public.fc_community_member(u.id) m
         WHERE u.team_id = v_me.team_id AND u.id <> v_me.user_id
           AND NOT public.fc_community_is_blocked(v_me.user_id, u.id));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_community_team() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_team() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
