-- Teste de 20261321_community_postagem.sql. Só lê: pode rodar no banco em uso.
DO $$
DECLARE
    v_left text;
BEGIN
    SELECT string_agg(p.proname, ', ') INTO v_left
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
       AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%')
       AND p.prosrc ~ 'ublicação|ublicações';
    IF v_left IS NOT NULL THEN RAISE EXCEPTION 'TESTE falhou: ainda dizem "publicação": %', v_left; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                     AND p.proname LIKE 'fn\_community\_%' AND p.prosrc LIKE '%comentou na sua postagem.%') THEN
        RAISE EXCEPTION 'TESTE falhou: aviso de comentário sem "postagem"';
    END IF;
    RAISE NOTICE 'TESTE ok';
END
$$;
