-- ============================================================================
-- Reverte a 20261307. ATENÇÃO: apaga as divulgações já registradas.
-- ============================================================================
BEGIN;
DROP TABLE IF EXISTS public.marketing_posts;
DROP FUNCTION IF EXISTS public.fn_marketing_posts_stamp();
COMMIT;

NOTIFY pgrst, 'reload schema';
