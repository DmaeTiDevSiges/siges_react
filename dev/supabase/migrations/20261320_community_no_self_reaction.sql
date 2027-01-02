-- ============================================================================
-- Migration: 20261320_community_no_self_reaction.sql
-- Depende de: 20261308 (Comunidade) e 20261316 (aviso de reação)
--
-- O autor não reage à própria publicação. Comentar nela continua permitido.
-- Reações que autores já deram a si mesmos ficam como estão; tirar a reação continua aceito.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Se a 20261308 ou a 20261316 for reaplicada, reaplique este arquivo: elas trazem a função antiga.
-- Reverter: 20261320_community_no_self_reaction_DOWN.sql · Teste: 20261320_community_no_self_reaction_TESTE.sql
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_community_react(p_post_id bigint, p_reaction text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_me     record;
    v_author bigint;
BEGIN
    SELECT * INTO v_me FROM public.fc_community_me(true);
    IF NOT public.fc_community_can_view(v_me.user_id, p_post_id) THEN
        RAISE EXCEPTION 'Publicação não disponível.' USING ERRCODE = '42501';
    END IF;
    SELECT p.author_id INTO v_author FROM public.community_posts p WHERE p.id = p_post_id;
    IF p_reaction IS NULL THEN
        DELETE FROM public.community_reactions r WHERE r.post_id = p_post_id AND r.user_id = v_me.user_id;
        DELETE FROM public.users_notifications n
         WHERE n.user_id_to = v_author AND n.user_id_from = v_me.user_id AND n.type = 'community_reaction'
           AND n.table_id = p_post_id AND NOT COALESCE(n.is_read, false);
        RETURN;
    END IF;
    IF p_reaction NOT IN ('CLAP', 'LOVE', 'IDEA') THEN
        RAISE EXCEPTION 'Reação inválida.' USING ERRCODE = '22023';
    END IF;
    IF v_author = v_me.user_id THEN
        RAISE EXCEPTION 'Você não pode reagir à sua própria publicação.' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.community_reactions (post_id, user_id, reaction) VALUES (p_post_id, v_me.user_id, p_reaction)
    ON CONFLICT (post_id, user_id) DO NOTHING;
    IF FOUND THEN
        PERFORM public.fc_community_notify(v_author, v_me.user_id, 'community_reaction', 'Nova reação',
                                           'reagiu à sua publicação.', p_post_id);
    ELSE
        UPDATE public.community_reactions r SET reaction = p_reaction
         WHERE r.post_id = p_post_id AND r.user_id = v_me.user_id;
    END IF;
END;
$$;

COMMIT;
