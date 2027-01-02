-- Reverte 20261321_community_postagem.sql: a Comunidade volta a dizer "publicação".

BEGIN;

DO $do$
DECLARE
    v_function record;
BEGIN
    FOR v_function IN
        SELECT p.oid
          FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace
           AND p.prokind = 'f'
           AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%')
           AND p.prosrc ~ 'ostagem|ostagens'
    LOOP
        EXECUTE replace(replace(pg_get_functiondef(v_function.oid), 'ostagem', 'ublicação'), 'ostagens', 'ublicações');
    END LOOP;
END
$do$;

COMMIT;
