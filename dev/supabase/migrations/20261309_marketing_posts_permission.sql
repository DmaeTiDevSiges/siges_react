-- ============================================================================
-- Migration: 20261309_marketing_posts_permission.sql
-- Depende de: 20261307 (marketing_posts), fc_has_route_permission e fn_users_caller
-- Spec: docs/superpowers/specs/2027-01-01-assistente-divulgacao-design.md
--
-- Divulgar deixa de ser só do Super Admin e vira uma permissão de perfil:
--   1. Rota 'marketing_posts'. Vale a opção "ver" do perfil. Nenhum perfil nasce
--      com ela, e só o Super Admin pode dar; ele mesmo sempre tem. É separada da 'community' (ver a Comunidade).
--   2. Empresa de quem criou a divulgação (company_id), preenchida pelo banco
--   3. Com a permissão, a pessoa lê e grava as divulgações da própria empresa;
--      o Super Admin, as de todas
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Aplicar ANTES de publicar a versão do app que usa a permissão.
-- Reverter: 20261309_marketing_posts_permission_DOWN.sql
-- Teste: 20261309_marketing_posts_permission_TESTE.sql
-- ============================================================================

BEGIN;

-- ── 1) Permissão ────────────────────────────────────────────────────────────
SELECT setval(
    pg_get_serial_sequence('public.cfg_routes', 'id'),
    GREATEST(
        (SELECT COALESCE(MAX(id), 1) FROM public.cfg_routes),
        (SELECT last_value FROM public.cfg_routes_id_seq)
    )
);

INSERT INTO public.cfg_routes (route_key, route_path, description, icon, parent_id, order_index, is_available, is_visible_to_admin)
VALUES (
    'marketing_posts',
    '/marketing-posts',
    'Divulgações (divulgar serviços no LinkedIn e Instagram)',
    'campaign',
    (SELECT id FROM public.cfg_routes WHERE route_key = 'orders'),
    2,
    true,
    false -- só o Super Admin dá esta permissão; o administrador da empresa não a vê
)
ON CONFLICT (route_key) DO NOTHING;

-- ── 2) Empresa da divulgação ────────────────────────────────────────────────
ALTER TABLE public.marketing_posts ADD COLUMN IF NOT EXISTS company_id bigint;
COMMENT ON COLUMN public.marketing_posts.company_id IS 'Empresa de quem criou, no momento da criação.';
CREATE INDEX IF NOT EXISTS idx_marketing_posts_company_id ON public.marketing_posts (company_id);

-- Autor, empresa e datas vêm do banco, nunca do app.
CREATE OR REPLACE FUNCTION public.fn_marketing_posts_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now timestamp := timezone('America/Sao_Paulo', now());
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.created_user_id := NULL;
        NEW.company_id := NULL;
        SELECT c.user_id, c.company_id INTO NEW.created_user_id, NEW.company_id
          FROM public.fn_users_caller() c LIMIT 1;
        NEW.created_at := v_now;
        NEW.published_at := CASE WHEN NEW.status = 'published' THEN v_now END;
    ELSE
        NEW.created_user_id := OLD.created_user_id;
        -- Só preenche a que faltava (divulgações anteriores a esta migration).
        NEW.company_id := COALESCE(OLD.company_id, NEW.company_id);
        NEW.created_at := OLD.created_at;
        NEW.published_at := CASE
            WHEN NEW.status <> 'published' THEN NULL
            WHEN OLD.status = 'published' THEN OLD.published_at
            ELSE v_now END;
    END IF;
    NEW.updated_at := v_now;
    RETURN NEW;
END $$;

UPDATE public.marketing_posts p
   SET company_id = COALESCE(t.company_id, u.company_id)
  FROM public.users u
  LEFT JOIN public.cfg_teams t ON t.id = u.team_id
 WHERE u.id = p.created_user_id AND p.company_id IS NULL;

-- ── 3) Acesso ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS marketing_posts_admin_super ON public.marketing_posts;
DROP POLICY IF EXISTS marketing_posts_access ON public.marketing_posts;
CREATE POLICY marketing_posts_access ON public.marketing_posts
    FOR ALL TO authenticated
    USING (
        (SELECT public.fc_is_admin_super())
        OR ((SELECT public.fc_has_route_permission('marketing_posts', 'view'))
            AND company_id = (SELECT c.company_id FROM public.fn_users_caller() c LIMIT 1))
    )
    WITH CHECK (
        (SELECT public.fc_is_admin_super())
        OR ((SELECT public.fc_has_route_permission('marketing_posts', 'view'))
            AND company_id = (SELECT c.company_id FROM public.fn_users_caller() c LIMIT 1))
    );

COMMENT ON TABLE public.marketing_posts IS
    'Posts de divulgação (LinkedIn/Instagram) feitos a partir do relatório do ativo aprovado. Exige a permissão marketing_posts.';

COMMIT;

NOTIFY pgrst, 'reload schema';
