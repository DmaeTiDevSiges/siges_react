-- ============================================================================
-- Migration: 20261316_community_reaction_notice.sql
-- Depende de: 20261308 (Comunidade)
-- Spec: docs/superpowers/specs/2027-01-01-community-reaction-notice-design.md
--
-- O autor da publicação passa a receber um aviso no sininho quando alguém reage.
--   - Um aviso por pessoa em cada publicação; trocar a reação não avisa de novo.
--   - Tirar a reação apaga o aviso ainda não lido.
--   - Não avisa a própria pessoa nem quem tem bloqueio (fc_community_notify).
-- Comentário, menção e elogio já avisavam e não mudam. O app não precisa de versão nova.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Se a 20261308 for reaplicada, reaplique este arquivo: ela traz a função antiga.
-- Reverter: 20261316_community_reaction_notice_DOWN.sql
-- Teste: 20261316_community_reaction_notice_TESTE.sql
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
