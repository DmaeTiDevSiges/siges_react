-- ============================================================================
-- Migration: 20261307_marketing_posts.sql
-- Depende de: 20261113 (fn_users_caller) e 20261259 (fc_is_admin_super)
-- Spec: docs/superpowers/specs/2027-01-01-assistente-divulgacao-design.md
--
-- Posts de divulgação gerados a partir do relatório do ativo aprovado.
-- Só o Super Admin lê e grava. Publicado exige texto, link e as 4 conferências.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar a versão do app com o botão Divulgar.
-- Reverter: 20261307_marketing_posts_DOWN.sql · Teste: 20261307_marketing_posts_TESTE.sql
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.marketing_posts (
    id                bigserial PRIMARY KEY,
    ova_id            bigint NOT NULL REFERENCES public.orders_visits_assets (id),
    channel           text NOT NULL CHECK (channel IN ('linkedin', 'instagram')),
    status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    body              text NOT NULL DEFAULT '',
    result            text NOT NULL DEFAULT '',
    duration          text NOT NULL DEFAULT '',
    before_photo_url  text,
    after_photo_url   text,
    allow_client_name boolean NOT NULL DEFAULT false,
    client_authorized boolean NOT NULL DEFAULT false,
    team_authorized   boolean NOT NULL DEFAULT false,
    ppe_ok            boolean NOT NULL DEFAULT false,
    photos_safe       boolean NOT NULL DEFAULT false,
    published_url     text,
    published_at      timestamp,
    created_user_id   bigint REFERENCES public.users (id) ON DELETE SET NULL,
    created_at        timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    updated_at        timestamp NOT NULL DEFAULT timezone('America/Sao_Paulo', now()),
    is_deleted        boolean NOT NULL DEFAULT false,
    CONSTRAINT marketing_posts_published_check CHECK (
        status <> 'published' OR (
            client_authorized AND team_authorized AND ppe_ok AND photos_safe
            AND btrim(body) <> '' AND COALESCE(published_url, '') LIKE 'https://_%'
        )
    )
);

COMMENT ON TABLE public.marketing_posts IS
    'Posts de divulgação (LinkedIn/Instagram) feitos a partir do relatório do ativo aprovado. Só Super Admin.';

CREATE INDEX IF NOT EXISTS idx_marketing_posts_ova_id ON public.marketing_posts (ova_id);
CREATE INDEX IF NOT EXISTS idx_marketing_posts_created_user_id ON public.marketing_posts (created_user_id);

-- Autor e datas vêm do banco, nunca do app.
CREATE OR REPLACE FUNCTION public.fn_marketing_posts_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.created_user_id := (SELECT c.user_id FROM public.fn_users_caller() c LIMIT 1);
        NEW.created_at := v_now;
        NEW.published_at := CASE WHEN NEW.status = 'published' THEN v_now END;
    ELSE
        NEW.created_user_id := OLD.created_user_id;
        NEW.created_at := OLD.created_at;
        NEW.published_at := CASE
            WHEN NEW.status <> 'published' THEN NULL
            WHEN OLD.status = 'published' THEN OLD.published_at
            ELSE v_now END;
    END IF;
    NEW.updated_at := v_now;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_marketing_posts_stamp ON public.marketing_posts;
CREATE TRIGGER trg_marketing_posts_stamp
    BEFORE INSERT OR UPDATE ON public.marketing_posts
    FOR EACH ROW EXECUTE FUNCTION public.fn_marketing_posts_stamp();

ALTER TABLE public.marketing_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.marketing_posts_id_seq FROM PUBLIC, anon, authenticated;
-- Sem DELETE: a exclusão do app é lógica (is_deleted).
GRANT SELECT, INSERT, UPDATE ON public.marketing_posts TO authenticated;
GRANT USAGE ON SEQUENCE public.marketing_posts_id_seq TO authenticated;

DROP POLICY IF EXISTS marketing_posts_admin_super ON public.marketing_posts;
CREATE POLICY marketing_posts_admin_super ON public.marketing_posts
    FOR ALL TO authenticated
    USING ((SELECT public.fc_is_admin_super()))
    WITH CHECK ((SELECT public.fc_is_admin_super()));

COMMIT;

NOTIFY pgrst, 'reload schema';
