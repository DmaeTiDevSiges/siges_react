-- Teste da 20261310. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de um ativo de visita.
BEGIN;

DO $$
DECLARE
    v_ova bigint; v_id bigint; v_channel text; v_url text; v_ok boolean; v_expected boolean;
BEGIN
    SELECT max(id) INTO v_ova FROM public.orders_visits_assets;
    IF v_ova IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: nenhum ativo de visita.'; END IF;

    FOR v_channel, v_url, v_expected IN VALUES
        ('community', '/community/post/55', true),
        ('community', 'https://exemplo.com/p', false),
        ('community', '/community/post/', false),
        ('community', NULL, false),
        ('linkedin', 'https://exemplo.com/p', true),
        ('linkedin', '/community/post/55', false)
    LOOP
        INSERT INTO public.marketing_posts (ova_id, channel, body, client_authorized, team_authorized, ppe_ok, photos_safe)
        VALUES (v_ova, v_channel, 'texto', true, true, true, true) RETURNING id INTO v_id;
        BEGIN
            UPDATE public.marketing_posts SET status = 'published', published_url = v_url WHERE id = v_id;
            v_ok := true;
        EXCEPTION WHEN check_violation THEN v_ok := false;
        END;
        IF v_ok <> v_expected THEN RAISE EXCEPTION 'TESTE falhou: canal %, link %, aceitou = %', v_channel, v_url, v_ok; END IF;
    END LOOP;

    -- Sem a conferência, a Comunidade também não publica
    INSERT INTO public.marketing_posts (ova_id, channel, body) VALUES (v_ova, 'community', 'texto') RETURNING id INTO v_id;
    BEGIN
        UPDATE public.marketing_posts SET status = 'published', published_url = '/community/post/55' WHERE id = v_id;
        v_ok := true;
    EXCEPTION WHEN check_violation THEN v_ok := false;
    END;
    IF v_ok THEN RAISE EXCEPTION 'TESTE falhou: publicou sem conferência'; END IF;
END $$;

ROLLBACK;
