-- Teste da 20261319 (rode depois dela). NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
-- Rode o arquivo INTEIRO de uma vez: um trecho sem o BEGIN gravaria dados reais.
-- Precisa de 1 usuário e de um ativo de visita cuja unidade tenha foto.
BEGIN;

DO $$
DECLARE
    v_user bigint; v_ova bigint; v_photo text; v_post bigint; v_json jsonb;
BEGIN
    SELECT min(id) INTO v_user FROM public.users;
    SELECT a.id, u.img_file_name INTO v_ova, v_photo
      FROM public.orders_visits_assets a JOIN public.units u ON u.id = a.before_unit_id
     WHERE u.img_file_path <> '' AND u.img_file_name <> '' LIMIT 1;
    IF v_user IS NULL OR v_ova IS NULL THEN RAISE EXCEPTION 'TESTE incompleto: usuário = %, ativo = %.', v_user, v_ova; END IF;

    INSERT INTO public.community_posts (client_uuid, author_id, audience, body)
    VALUES (gen_random_uuid(), v_user, 'ALL', E'Unidade: Teste\n\nTexto') RETURNING id INTO v_post;

    v_json := public.fc_community_post_json(v_user, v_post);
    IF v_json->>'id' IS DISTINCT FROM v_post::text OR v_json->>'unit_img_file_name' IS NOT NULL THEN
        RAISE EXCEPTION 'TESTE falhou: publicação comum não tem foto da unidade (%)', v_json;
    END IF;

    INSERT INTO public.marketing_posts (ova_id, channel, status, body, client_authorized, team_authorized, ppe_ok, photos_safe, published_url)
    VALUES (v_ova, 'community', 'published', 'Texto', true, true, true, true, '/community/post/' || v_post);
    IF public.fc_community_post_json(v_user, v_post)->>'unit_img_file_name' IS DISTINCT FROM v_photo THEN
        RAISE EXCEPTION 'TESTE falhou: a foto da unidade não veio';
    END IF;

    UPDATE public.community_posts SET body = 'Texto' WHERE id = v_post;
    IF public.fc_community_post_json(v_user, v_post)->>'unit_img_file_name' IS NOT NULL THEN
        RAISE EXCEPTION 'TESTE falhou: sem a unidade no texto, a foto não pode sair';
    END IF;
END $$;

ROLLBACK;
