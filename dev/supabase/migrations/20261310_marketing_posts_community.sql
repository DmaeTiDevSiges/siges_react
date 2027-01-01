-- ============================================================================
-- Migration: 20261310_marketing_posts_community.sql
-- Depende de: 20261307 (marketing_posts) e 20261308 (Comunidade)
-- Spec: docs/superpowers/specs/2027-01-01-assistente-divulgacao-design.md
--
-- A Comunidade do SIGES vira um canal do assistente de divulgação. Nela, o link do
-- publicado é o caminho dentro do app: /community/post/<id>.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar a versão do app com esse canal.
-- Reverter: 20261310_marketing_posts_community_DOWN.sql · Teste: 20261310_marketing_posts_community_TESTE.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.marketing_posts DROP CONSTRAINT IF EXISTS marketing_posts_channel_check;
ALTER TABLE public.marketing_posts ADD CONSTRAINT marketing_posts_channel_check
    CHECK (channel IN ('linkedin', 'instagram', 'community'));

ALTER TABLE public.marketing_posts DROP CONSTRAINT IF EXISTS marketing_posts_published_check;
ALTER TABLE public.marketing_posts ADD CONSTRAINT marketing_posts_published_check CHECK (
    status <> 'published' OR (
        client_authorized AND team_authorized AND ppe_ok AND photos_safe AND btrim(body) <> ''
        AND CASE WHEN channel = 'community'
                 THEN COALESCE(published_url, '') ~ '^/community/post/[0-9]+$'
                 ELSE COALESCE(published_url, '') LIKE 'https://_%' END
    )
);

COMMENT ON TABLE public.marketing_posts IS
    'Posts de divulgação (LinkedIn/Instagram/Comunidade) feitos a partir do relatório do ativo aprovado. Permissão marketing_posts, por empresa.';

COMMIT;

NOTIFY pgrst, 'reload schema';
