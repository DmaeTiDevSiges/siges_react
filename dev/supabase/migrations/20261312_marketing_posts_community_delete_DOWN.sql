-- ============================================================================
-- Reverte a 20261312: excluir na Comunidade deixa de tirar o registro de Divulgações.
-- Os registros já tirados não voltam.
-- ============================================================================
BEGIN;
DROP TRIGGER IF EXISTS trg_community_posts_marketing_deleted ON public.community_posts;
DROP FUNCTION IF EXISTS public.fc_marketing_posts_community_deleted();
COMMIT;
