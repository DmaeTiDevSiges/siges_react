-- ============================================================================
-- Reverte a 20261313. A limpeza do Worker para de apagar (o banco deixa de responder) e passa a aparecer como falha:
-- tire também o cron de workers/r2-files/wrangler.toml. Fotos já apagadas não voltam.
-- ============================================================================
BEGIN;
DROP FUNCTION IF EXISTS public.fn_community_photos_to_purge(text[]);
DROP TRIGGER IF EXISTS trg_community_posts_stamp_deleted ON public.community_posts;
DROP FUNCTION IF EXISTS public.fc_community_posts_stamp_deleted();
ALTER TABLE public.community_posts DROP COLUMN IF EXISTS deleted_at;
COMMIT;

NOTIFY pgrst, 'reload schema';
