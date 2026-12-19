-- ============================================================================
-- Migration: 20261259_lock_profiles_routes.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261258.
--
-- Problema (revisão de segurança de 19/12/2026):
--   * cfg_profiles, cfg_profiles_access, cfg_profiles_permissions, cfg_routes e
--     api_keys tinham a policy "Universal Access" (USING true WITH CHECK true):
--     qualquer usuário LOGADO gravava nelas pela API. Bastava dar ao próprio
--     perfil can_edit em todas as rotas para passar em fc_has_route_permission
--     (usada em ~26 policies).
--   * fc_update_profile_routes é SECURITY DEFINER, liberada para authenticated
--     e não conferia quem chama: mesmo efeito, por RPC.
--
-- Regras novas (iguais ao que a tela ProfilePermissionsScreen já faz):
--   LEITURA  — perfis, permissões e rotas: qualquer usuário logado (o app
--              lista perfis no cadastro de usuários e monta o menu).
--   ROTAS    — gravar cfg_routes: só super admin (tela RouteManagement).
--   PERFIS   — gravar cfg_profiles: super admin; administrador da empresa
--              (is_admin) só nos perfis da PRÓPRIA empresa.
--   ACESSOS  — gravar cfg_profiles_access: super admin; administrador da
--              empresa só em perfis da própria empresa e só nas rotas
--              disponíveis e visíveis ao admin (is_available e
--              is_visible_to_admin, as mesmas de getAllRoutesForCompanyAdmin).
--              Acessos a rotas ocultas dados pelo super admin são PRESERVADOS
--              quando o admin da empresa salva o perfil.
--   LEGADO   — cfg_profiles_permissions (não usada pelo app): grava só super admin.
--   API_KEYS — não usada pelo app (n8n usa service_role, que ignora RLS):
--              só super admin lê ou grava.
--
-- Empresa de quem chama = fn_users_caller().company_id (empresa da equipe;
-- sem equipe, users.company_id), a mesma regra das outras travas.
--
-- Sem usuário autenticado (SQL Editor, service_role, n8n) não há restrição.
-- Idempotente. Reverter: 20261259_lock_profiles_routes_DOWN.sql
-- Teste: 20261259_lock_profiles_routes_TESTE.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_caller()') IS NULL
       OR to_regprocedure('public.fc_is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fn_users_caller ou fc_is_admin (aplique a 20261256 antes)';
    END IF;
END $$;

-- ── Auxiliares ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fc_is_admin_super()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((SELECT c.is_admin_super FROM public.fn_users_caller() c LIMIT 1), false);
$$;
REVOKE ALL ON FUNCTION public.fc_is_admin_super() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_is_admin_super() TO authenticated, service_role;

-- Pode quem chama administrar o perfil? Super admin: qualquer um.
-- Administrador (is_admin): perfis da própria empresa.
CREATE OR REPLACE FUNCTION public.fc_can_manage_profile(p_profile_id bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((
        SELECT c.is_admin_super
            OR (c.is_admin AND c.company_id IS NOT NULL AND EXISTS (
                    SELECT 1 FROM public.cfg_profiles p
                     WHERE p.id = p_profile_id AND p.company_id = c.company_id))
          FROM public.fn_users_caller() c
         LIMIT 1
    ), false);
$$;
REVOKE ALL ON FUNCTION public.fc_can_manage_profile(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_can_manage_profile(bigint) TO authenticated, service_role;

-- Rota que o administrador de empresa pode conceder (a lista que a tela mostra).
CREATE OR REPLACE FUNCTION public.fc_route_visible_to_admin(p_route_id bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.cfg_routes r
         WHERE r.id = p_route_id
           AND r.is_available IS TRUE
           AND COALESCE(r.is_visible_to_admin, true) IS TRUE);
$$;
REVOKE ALL ON FUNCTION public.fc_route_visible_to_admin(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_route_visible_to_admin(bigint) TO authenticated, service_role;

-- ── 1) cfg_routes ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_routes;
ALTER TABLE public.cfg_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cfg_routes FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.cfg_routes FROM authenticated;

DROP POLICY IF EXISTS cfg_routes_select ON public.cfg_routes;
CREATE POLICY cfg_routes_select ON public.cfg_routes
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cfg_routes_insert ON public.cfg_routes;
CREATE POLICY cfg_routes_insert ON public.cfg_routes
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.fc_is_admin_super()));

DROP POLICY IF EXISTS cfg_routes_update ON public.cfg_routes;
CREATE POLICY cfg_routes_update ON public.cfg_routes
    FOR UPDATE TO authenticated
    USING ((SELECT public.fc_is_admin_super()))
    WITH CHECK ((SELECT public.fc_is_admin_super()));

DROP POLICY IF EXISTS cfg_routes_delete ON public.cfg_routes;
CREATE POLICY cfg_routes_delete ON public.cfg_routes
    FOR DELETE TO authenticated
    USING ((SELECT public.fc_is_admin_super()));

-- ── 2) cfg_profiles ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles;
ALTER TABLE public.cfg_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cfg_profiles FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.cfg_profiles FROM authenticated;

DROP POLICY IF EXISTS cfg_profiles_select ON public.cfg_profiles;
CREATE POLICY cfg_profiles_select ON public.cfg_profiles
    FOR SELECT TO authenticated USING (true);

-- INSERT: a linha ainda não existe, então a empresa vem da própria linha nova.
DROP POLICY IF EXISTS cfg_profiles_insert ON public.cfg_profiles;
CREATE POLICY cfg_profiles_insert ON public.cfg_profiles
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT public.fc_is_admin_super())
        OR EXISTS (SELECT 1 FROM public.fn_users_caller() c
                    WHERE c.is_admin AND c.company_id IS NOT NULL
                      AND c.company_id = cfg_profiles.company_id)
    );

-- UPDATE: perfil atual da empresa (USING) e continua nela (WITH CHECK).
DROP POLICY IF EXISTS cfg_profiles_update ON public.cfg_profiles;
CREATE POLICY cfg_profiles_update ON public.cfg_profiles
    FOR UPDATE TO authenticated
    USING (public.fc_can_manage_profile(id))
    WITH CHECK (
        (SELECT public.fc_is_admin_super())
        OR EXISTS (SELECT 1 FROM public.fn_users_caller() c
                    WHERE c.is_admin AND c.company_id IS NOT NULL
                      AND c.company_id = cfg_profiles.company_id)
    );

DROP POLICY IF EXISTS cfg_profiles_delete ON public.cfg_profiles;
CREATE POLICY cfg_profiles_delete ON public.cfg_profiles
    FOR DELETE TO authenticated
    USING (public.fc_can_manage_profile(id));

-- ── 3) cfg_profiles_access ─────────────────────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles_access;
ALTER TABLE public.cfg_profiles_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cfg_profiles_access FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.cfg_profiles_access FROM authenticated;

DROP POLICY IF EXISTS cfg_profiles_access_select ON public.cfg_profiles_access;
CREATE POLICY cfg_profiles_access_select ON public.cfg_profiles_access
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cfg_profiles_access_insert ON public.cfg_profiles_access;
CREATE POLICY cfg_profiles_access_insert ON public.cfg_profiles_access
    FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT public.fc_is_admin_super())
        OR (public.fc_can_manage_profile(profile_id) AND public.fc_route_visible_to_admin(route_id))
    );

DROP POLICY IF EXISTS cfg_profiles_access_update ON public.cfg_profiles_access;
CREATE POLICY cfg_profiles_access_update ON public.cfg_profiles_access
    FOR UPDATE TO authenticated
    USING (
        (SELECT public.fc_is_admin_super())
        OR (public.fc_can_manage_profile(profile_id) AND public.fc_route_visible_to_admin(route_id))
    )
    WITH CHECK (
        (SELECT public.fc_is_admin_super())
        OR (public.fc_can_manage_profile(profile_id) AND public.fc_route_visible_to_admin(route_id))
    );

-- DELETE: o admin da empresa só apaga acessos de rotas que ele vê; os de rotas
-- ocultas (dados pelo super admin) ficam (updateCompanyProfile apaga tudo e regrava).
DROP POLICY IF EXISTS cfg_profiles_access_delete ON public.cfg_profiles_access;
CREATE POLICY cfg_profiles_access_delete ON public.cfg_profiles_access
    FOR DELETE TO authenticated
    USING (
        (SELECT public.fc_is_admin_super())
        OR (public.fc_can_manage_profile(profile_id) AND public.fc_route_visible_to_admin(route_id))
    );

-- ── 4) cfg_profiles_permissions (legado) ───────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles_permissions;
ALTER TABLE public.cfg_profiles_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cfg_profiles_permissions FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.cfg_profiles_permissions FROM authenticated;

DROP POLICY IF EXISTS cfg_profiles_permissions_select ON public.cfg_profiles_permissions;
CREATE POLICY cfg_profiles_permissions_select ON public.cfg_profiles_permissions
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cfg_profiles_permissions_write ON public.cfg_profiles_permissions;
CREATE POLICY cfg_profiles_permissions_write ON public.cfg_profiles_permissions
    FOR ALL TO authenticated
    USING ((SELECT public.fc_is_admin_super()))
    WITH CHECK ((SELECT public.fc_is_admin_super()));

-- ── 5) api_keys ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.api_keys;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_keys FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.api_keys FROM authenticated;

DROP POLICY IF EXISTS api_keys_super_admin ON public.api_keys;
CREATE POLICY api_keys_super_admin ON public.api_keys
    FOR ALL TO authenticated
    USING ((SELECT public.fc_is_admin_super()))
    WITH CHECK ((SELECT public.fc_is_admin_super()));

-- ── 6) fc_update_profile_routes: confere quem chama ────────────────────────
-- Mesma assinatura. Super admin: troca todos os acessos do perfil (como antes).
-- Administrador da empresa: só perfis da empresa; troca apenas os acessos das
-- rotas visíveis ao admin e ignora as demais (copiar permissões de um perfil
-- que tem rota oculta não falha, só não copia a oculta).
CREATE OR REPLACE FUNCTION public.fc_update_profile_routes(p_profile_id bigint, p_routes jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_super boolean;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Login necessário.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.cfg_profiles p WHERE p.id = p_profile_id) THEN
        RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT public.fc_can_manage_profile(p_profile_id) THEN
        RAISE EXCEPTION 'Somente administrador da empresa do perfil pode alterar as permissões.' USING ERRCODE = '42501';
    END IF;

    v_super := public.fc_is_admin_super();

    DELETE FROM public.cfg_profiles_access pa
     WHERE pa.profile_id = p_profile_id
       AND (v_super OR public.fc_route_visible_to_admin(pa.route_id));

    INSERT INTO public.cfg_profiles_access (
        profile_id, route_id, can_view, can_create, can_edit, can_delete, can_search
    )
    SELECT
        p_profile_id,
        (route->>'route_id')::bigint,
        COALESCE((route->>'can_view')::boolean, false),
        COALESCE((route->>'can_create')::boolean, false),
        COALESCE((route->>'can_edit')::boolean, false),
        COALESCE((route->>'can_delete')::boolean, false),
        COALESCE((route->>'can_search')::boolean, false)
    FROM jsonb_array_elements(COALESCE(p_routes, '[]'::jsonb)) AS route
    WHERE (route->>'route_id') IS NOT NULL
      AND (v_super OR public.fc_route_visible_to_admin((route->>'route_id')::bigint));
END;
$$;
REVOKE ALL ON FUNCTION public.fc_update_profile_routes(bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_update_profile_routes(bigint, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Conferência (rode depois): nenhuma das cinco tabelas deve aparecer.
SELECT tablename, policyname
  FROM pg_policies
 WHERE schemaname = 'public'
   AND policyname = 'Universal Access'
   AND tablename IN ('cfg_profiles', 'cfg_profiles_access', 'cfg_profiles_permissions', 'cfg_routes', 'api_keys');
