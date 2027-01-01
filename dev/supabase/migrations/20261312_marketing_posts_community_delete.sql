-- ============================================================================
-- Migration: 20261312_marketing_posts_community_delete.sql
-- Depende de: 20261308 (Comunidade) e 20261310 (canal community)
-- Spec: docs/superpowers/specs/2027-01-01-assistente-divulgacao-design.md
--
-- Excluir a publicação na Comunidade tira também o registro dela em Divulgações e o aviso
-- "Já divulgado" do relatório. Vale para quem quer que exclua (autor ou moderador), por isso fica no banco.
-- Corrige também os registros de publicações que já foram excluídas.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261312_marketing_posts_community_delete_DOWN.sql · Teste: 20261312_marketing_posts_community_delete_TESTE.sql
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_marketing_posts_community_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE public.marketing_posts m SET is_deleted = true
     WHERE m.channel = 'community' AND m.published_url = '/community/post/' || NEW.id AND NOT m.is_deleted;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fc_marketing_posts_community_deleted() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_posts_marketing_deleted ON public.community_posts;
CREATE TRIGGER trg_community_posts_marketing_deleted
    AFTER UPDATE OF is_deleted ON public.community_posts
    FOR EACH ROW WHEN (NEW.is_deleted AND NOT OLD.is_deleted)
    EXECUTE FUNCTION public.fc_marketing_posts_community_deleted();

-- Já excluídas antes desta migration
UPDATE public.marketing_posts m SET is_deleted = true
  FROM public.community_posts p
 WHERE m.channel = 'community' AND m.published_url = '/community/post/' || p.id
   AND p.is_deleted AND NOT m.is_deleted;

COMMIT;
