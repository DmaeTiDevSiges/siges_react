-- ============================================================================
-- Migration: 20261256_fix_gestores_empresa.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261255.
--
-- Fecha três caminhos pela API que deixavam qualquer usuário logado virar
-- aprovador de orçamento ou ver dados de outra empresa:
--   1. contracts_managers: escrita só para administrador ou permissão de editar
--      contratos (rota 'contracts'). Leitura continua aberta a usuários logados.
--   2. users: mudar a EMPRESA de um usuário (pela equipe ou por users.company_id)
--      passa a exigir administrador. Trocar de equipe na mesma empresa continua
--      livre, e quem ainda não tem empresa pode receber a primeira.
--   3. cfg_teams: mudar a empresa de uma equipe passa a exigir administrador.
--
-- Sem usuário autenticado (SQL Editor, service_role) não há restrição.
-- Idempotente. Reverter: 20261256_fix_gestores_empresa_DOWN.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.fn_users_caller()') IS NULL
       OR to_regprocedure('public.fc_has_route_permission(character varying, character varying)') IS NULL THEN
        RAISE EXCEPTION 'Estrutura base ausente: fn_users_caller ou fc_has_route_permission';
    END IF;
END $$;

-- ── Auxiliar ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fc_is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((SELECT c.is_admin OR c.is_admin_super FROM public.fn_users_caller() c LIMIT 1), false);
$$;
REVOKE ALL ON FUNCTION public.fc_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_is_admin() TO authenticated, service_role;

-- ── 1) Gestores de contrato ────────────────────────────────────────────────
DROP POLICY IF EXISTS "Universal Access" ON public.contracts_managers;
REVOKE ALL ON TABLE public.contracts_managers FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.contracts_managers FROM authenticated;

DROP POLICY IF EXISTS contracts_managers_select ON public.contracts_managers;
CREATE POLICY contracts_managers_select ON public.contracts_managers
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS contracts_managers_write ON public.contracts_managers;
CREATE POLICY contracts_managers_write ON public.contracts_managers
    FOR ALL TO authenticated
    USING (public.fc_is_admin() OR public.fc_has_route_permission('contracts', 'edit'))
    WITH CHECK (public.fc_is_admin() OR public.fc_has_route_permission('contracts', 'edit'));

-- ── 2) Empresa do usuário ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_guard_users_company_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_old bigint;
    v_new bigint;
BEGIN
    IF auth.uid() IS NULL
       OR (NEW.team_id IS NOT DISTINCT FROM OLD.team_id AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id) THEN
        RETURN NEW;
    END IF;

    -- Mesma regra de empresa do app: a da equipe; sem equipe, users.company_id.
    v_old := COALESCE((SELECT t.company_id FROM public.cfg_teams t WHERE t.id = OLD.team_id), OLD.company_id);
    v_new := COALESCE((SELECT t.company_id FROM public.cfg_teams t WHERE t.id = NEW.team_id), NEW.company_id);

    IF v_old IS NOT NULL AND v_new IS DISTINCT FROM v_old AND NOT public.fc_is_admin() THEN
        RAISE EXCEPTION 'Somente administrador pode mudar o usuário de empresa.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_guard_users_company_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_users_company_change ON public.users;
CREATE TRIGGER trg_guard_users_company_change
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_users_company_change();

-- ── 3) Empresa da equipe ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_guard_teams_company_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF auth.uid() IS NOT NULL
       AND NEW.company_id IS DISTINCT FROM OLD.company_id
       AND NOT public.fc_is_admin() THEN
        RAISE EXCEPTION 'Somente administrador pode mudar a empresa de uma equipe.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_guard_teams_company_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_teams_company_change ON public.cfg_teams;
CREATE TRIGGER trg_guard_teams_company_change
    BEFORE UPDATE ON public.cfg_teams
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_teams_company_change();

NOTIFY pgrst, 'reload schema';

COMMIT;
