-- Teste da 20261312. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 1 usuário e de um ativo de visita.
BEGIN;

DO $$
DECLARE
    v_user bigint; v_ova bigint; v_gone bigint; v_kept bigint; v_m_gone bigint; v_m_kept bigint;
BEGIN
    SELECT min(id) INTO v_user FROM public.users;
    SELECT max(id) INTO v_ova FROM public.orders_visits_assets;
    IF v_user IS NULL OR v_ova IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: usuário = %, ativo de visita = %.', v_user, v_ova; END IF;

    INSERT INTO public.community_posts (client_uuid, author_id, audience, body) VALUES (gen_random_uuid(), v_user, 'ALL', 'a') RETURNING id INTO v_gone;
    INSERT INTO public.community_posts (client_uuid, author_id, audience, body) VALUES (gen_random_uuid(), v_user, 'ALL', 'b') RETURNING id INTO v_kept;
    INSERT INTO public.marketing_posts (ova_id, channel, status, body, client_authorized, team_authorized, ppe_ok, photos_safe, published_url)
    VALUES (v_ova, 'community', 'published', 'a', true, true, true, true, '/community/post/' || v_gone) RETURNING id INTO v_m_gone;
    INSERT INTO public.marketing_posts (ova_id, channel, status, body, client_authorized, team_authorized, ppe_ok, photos_safe, published_url)
    VALUES (v_ova, 'community', 'published', 'b', true, true, true, true, '/community/post/' || v_kept) RETURNING id INTO v_m_kept;

    UPDATE public.community_posts SET body = 'editada' WHERE id = v_gone;
    IF (SELECT is_deleted FROM public.marketing_posts WHERE id = v_m_gone) THEN RAISE EXCEPTION 'TESTE falhou: editar tirou o registro'; END IF;

    UPDATE public.community_posts SET is_deleted = true WHERE id = v_gone;
    IF NOT (SELECT is_deleted FROM public.marketing_posts WHERE id = v_m_gone) THEN RAISE EXCEPTION 'TESTE falhou: o registro continuou'; END IF;
    IF (SELECT is_deleted FROM public.marketing_posts WHERE id = v_m_kept) THEN RAISE EXCEPTION 'TESTE falhou: tirou o registro de outro post'; END IF;

    IF EXISTS (SELECT 1 FROM public.marketing_posts m JOIN public.community_posts p ON m.published_url = '/community/post/' || p.id
                WHERE m.channel = 'community' AND p.is_deleted AND NOT m.is_deleted) THEN
        RAISE EXCEPTION 'TESTE falhou: ainda há registro de post já excluído';
    END IF;
END $$;

ROLLBACK;
