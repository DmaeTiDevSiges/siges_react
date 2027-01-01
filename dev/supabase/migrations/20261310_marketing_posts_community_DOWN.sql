-- ============================================================================
-- Reverte a 20261310. ATENÇÃO: apaga de Divulgações os registros do canal Comunidade.
-- As publicações que já estão na Comunidade continuam lá.
-- ============================================================================
BEGIN;

DELETE FROM public.marketing_posts WHERE channel = 'community';

ALTER TABLE public.marketing_posts DROP CONSTRAINT IF EXISTS marketing_posts_channel_check;
ALTER TABLE public.marketing_posts ADD CONSTRAINT marketing_posts_channel_check
    CHECK (channel IN ('linkedin', 'instagram'));

ALTER TABLE public.marketing_posts DROP CONSTRAINT IF EXISTS marketing_posts_published_check;
ALTER TABLE public.marketing_posts ADD CONSTRAINT marketing_posts_published_check CHECK (
    status <> 'published' OR (
        client_authorized AND team_authorized AND ppe_ok AND photos_safe
        AND btrim(body) <> '' AND COALESCE(published_url, '') LIKE 'https://_%'
    )
);

COMMIT;

NOTIFY pgrst, 'reload schema';
