-- ============================================================================
-- Reverte a 20261316: reagir volta a não avisar o autor.
-- Os avisos de reação já enviados continuam no sininho.
-- ============================================================================
BEGIN;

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

COMMIT;
