-- ============================================================================
-- Reverte a 20261308. ATENÇÃO: apaga publicações, comentários, bloqueios e as denúncias da Comunidade.
-- As fotos continuam no bucket privado e os avisos já enviados, no sininho.
-- ============================================================================
BEGIN;

DO $$
DECLARE f record;
BEGIN
    FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND (p.proname LIKE 'fn\_community\_%' OR p.proname LIKE 'fc\_community\_%') LOOP
        EXECUTE format('DROP FUNCTION %s', f.sig);
    END LOOP;
END $$;

DELETE FROM public.content_reports WHERE source IN ('POST', 'COMMENT', 'USER');
DROP INDEX IF EXISTS public.uq_content_reports_user;
ALTER TABLE public.content_reports
    DROP COLUMN IF EXISTS community_post_id,
    DROP COLUMN IF EXISTS community_comment_id,
    DROP CONSTRAINT IF EXISTS content_reports_source_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_source_check CHECK (source IN ('CHAT', 'AI'));

DROP TABLE IF EXISTS public.community_mentions, public.community_reactions, public.community_comments,
                     public.community_posts, public.community_blocks, public.community_rules_acceptances;

DELETE FROM public.cfg_profiles_access WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'community');
DELETE FROM public.cfg_routes WHERE route_key = 'community';

COMMIT;

NOTIFY pgrst, 'reload schema';
