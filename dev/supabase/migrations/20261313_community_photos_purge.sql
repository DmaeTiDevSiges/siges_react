-- ============================================================================
-- Migration: 20261313_community_photos_purge.sql
-- Depende de: 20261304 (content_reports) e 20261308 (Comunidade)
-- Spec: docs/superpowers/specs/2027-01-01-community-design.md
--
-- Limpeza das fotos da Comunidade, feita todo dia pelo Worker r2-files.
--   1. community_posts.deleted_at: quando foi excluída (as já excluídas contam a partir de agora)
--   2. fn_community_photos_to_purge: dos caminhos recebidos, quais podem ser apagados
-- Esta migration não apaga nada.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar o Worker r2-files com a limpeza.
-- Reverter: 20261313_community_photos_purge_DOWN.sql · Teste: 20261313_community_photos_purge_TESTE.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS deleted_at timestamp;
COMMENT ON COLUMN public.community_posts.deleted_at IS 'Quando foi excluída; 30 dias depois as fotos são apagadas do armazenamento.';

CREATE OR REPLACE FUNCTION public.fc_community_posts_stamp_deleted() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
    NEW.deleted_at := CASE WHEN NEW.is_deleted THEN timezone('America/Sao_Paulo', now()) END;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fc_community_posts_stamp_deleted() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_community_posts_stamp_deleted ON public.community_posts;
CREATE TRIGGER trg_community_posts_stamp_deleted
    BEFORE UPDATE OF is_deleted ON public.community_posts
    FOR EACH ROW WHEN (NEW.is_deleted IS DISTINCT FROM OLD.is_deleted)
    EXECUTE FUNCTION public.fc_community_posts_stamp_deleted();

UPDATE public.community_posts SET deleted_at = timezone('America/Sao_Paulo', now()) WHERE is_deleted AND deleted_at IS NULL;

-- Podem sair: foto sem publicação (o Worker só pergunta pelas enviadas há mais de 30 dias) e a de publicação excluída
-- há mais de 30 dias sem denúncia nela nem nos comentários. Só lê. Aberta ao anon porque o Worker não tem login:
-- quem chama precisa já saber o caminho, que é aleatório, e só descobre se a foto está fora de uso.
CREATE OR REPLACE FUNCTION public.fn_community_photos_to_purge(p_paths text[]) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT COALESCE(array_agg(x.path), '{}')
      FROM (SELECT path FROM unnest(p_paths) AS u(path) LIMIT 1000) x
     WHERE x.path LIKE 'community/%'
       AND NOT EXISTS (
           SELECT 1 FROM public.community_posts p
            WHERE p.photos @> ARRAY[x.path]
              AND (NOT p.is_deleted
                   OR p.deleted_at IS NULL
                   OR p.deleted_at > timezone('America/Sao_Paulo', now()) - interval '30 days'
                   OR EXISTS (SELECT 1 FROM public.content_reports r WHERE r.community_post_id = p.id)));
$$;
REVOKE ALL ON FUNCTION public.fn_community_photos_to_purge(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_community_photos_to_purge(text[]) TO anon;

COMMIT;

NOTIFY pgrst, 'reload schema';
