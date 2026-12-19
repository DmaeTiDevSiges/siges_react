-- ============================================================================
-- DOWN de 20261259_lock_profiles_routes.sql
-- Volta à situação anterior (policy "Universal Access" e fc_update_profile_routes
-- sem conferência de quem chama). ATENÇÃO: reabre a falha de segurança; use só
-- se a 20261259 quebrar algo em produção, e corrija em seguida.
-- ============================================================================

BEGIN;

-- cfg_routes
DROP POLICY IF EXISTS cfg_routes_select ON public.cfg_routes;
DROP POLICY IF EXISTS cfg_routes_insert ON public.cfg_routes;
DROP POLICY IF EXISTS cfg_routes_update ON public.cfg_routes;
DROP POLICY IF EXISTS cfg_routes_delete ON public.cfg_routes;
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_routes;
CREATE POLICY "Universal Access" ON public.cfg_routes USING (true) WITH CHECK (true);

-- cfg_profiles
DROP POLICY IF EXISTS cfg_profiles_select ON public.cfg_profiles;
DROP POLICY IF EXISTS cfg_profiles_insert ON public.cfg_profiles;
DROP POLICY IF EXISTS cfg_profiles_update ON public.cfg_profiles;
DROP POLICY IF EXISTS cfg_profiles_delete ON public.cfg_profiles;
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles;
CREATE POLICY "Universal Access" ON public.cfg_profiles USING (true) WITH CHECK (true);

-- cfg_profiles_access
DROP POLICY IF EXISTS cfg_profiles_access_select ON public.cfg_profiles_access;
DROP POLICY IF EXISTS cfg_profiles_access_insert ON public.cfg_profiles_access;
DROP POLICY IF EXISTS cfg_profiles_access_update ON public.cfg_profiles_access;
DROP POLICY IF EXISTS cfg_profiles_access_delete ON public.cfg_profiles_access;
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles_access;
CREATE POLICY "Universal Access" ON public.cfg_profiles_access USING (true) WITH CHECK (true);

-- cfg_profiles_permissions
DROP POLICY IF EXISTS cfg_profiles_permissions_select ON public.cfg_profiles_permissions;
DROP POLICY IF EXISTS cfg_profiles_permissions_write ON public.cfg_profiles_permissions;
DROP POLICY IF EXISTS "Universal Access" ON public.cfg_profiles_permissions;
CREATE POLICY "Universal Access" ON public.cfg_profiles_permissions USING (true) WITH CHECK (true);

-- api_keys
DROP POLICY IF EXISTS api_keys_super_admin ON public.api_keys;
DROP POLICY IF EXISTS "Universal Access" ON public.api_keys;
CREATE POLICY "Universal Access" ON public.api_keys USING (true) WITH CHECK (true);

-- Grants de authenticated retirados pela 20261259 (o acesso de anon continua
-- fechado, como na 20261112).
GRANT TRUNCATE, REFERENCES, TRIGGER ON TABLE
    public.cfg_routes, public.cfg_profiles, public.cfg_profiles_access,
    public.cfg_profiles_permissions, public.api_keys
    TO authenticated;

-- fc_update_profile_routes como antes
CREATE OR REPLACE FUNCTION public.fc_update_profile_routes(p_profile_id bigint, p_routes jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.cfg_profiles_access
    WHERE profile_id = p_profile_id;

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
    FROM jsonb_array_elements(p_routes) AS route
    WHERE (route->>'route_id') IS NOT NULL;
END;
$$;

DROP FUNCTION IF EXISTS public.fc_can_manage_profile(bigint);
DROP FUNCTION IF EXISTS public.fc_route_visible_to_admin(bigint);
DROP FUNCTION IF EXISTS public.fc_is_admin_super();

NOTIFY pgrst, 'reload schema';

COMMIT;
