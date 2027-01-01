-- ============================================================================
-- Reverte a 20261309: divulgar volta a ser só do Super Admin.
-- As divulgações continuam; perde-se a empresa delas e a permissão dada aos perfis.
-- ============================================================================
BEGIN;

DROP POLICY IF EXISTS marketing_posts_access ON public.marketing_posts;
DROP POLICY IF EXISTS marketing_posts_admin_super ON public.marketing_posts;
CREATE POLICY marketing_posts_admin_super ON public.marketing_posts
    FOR ALL TO authenticated
    USING ((SELECT public.fc_is_admin_super()))
    WITH CHECK ((SELECT public.fc_is_admin_super()));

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

ALTER TABLE public.marketing_posts DROP COLUMN IF EXISTS company_id;
DELETE FROM public.cfg_profiles_access
 WHERE route_id = (SELECT id FROM public.cfg_routes WHERE route_key = 'marketing_posts');
DELETE FROM public.cfg_routes WHERE route_key = 'marketing_posts';
COMMENT ON TABLE public.marketing_posts IS
    'Posts de divulgação (LinkedIn/Instagram) feitos a partir do relatório do ativo aprovado. Só Super Admin.';

COMMIT;

NOTIFY pgrst, 'reload schema';
