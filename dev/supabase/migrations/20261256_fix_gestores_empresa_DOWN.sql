-- Reverte a 20261256_fix_gestores_empresa.sql (volta ao acesso livre anterior).
BEGIN;

DROP TRIGGER IF EXISTS trg_guard_teams_company_change ON public.cfg_teams;
DROP FUNCTION IF EXISTS public.fn_guard_teams_company_change();
DROP TRIGGER IF EXISTS trg_guard_users_company_change ON public.users;
DROP FUNCTION IF EXISTS public.fn_guard_users_company_change();

DROP POLICY IF EXISTS contracts_managers_write ON public.contracts_managers;
DROP POLICY IF EXISTS contracts_managers_select ON public.contracts_managers;
DROP POLICY IF EXISTS "Universal Access" ON public.contracts_managers;
CREATE POLICY "Universal Access" ON public.contracts_managers USING (true) WITH CHECK (true);
GRANT ALL ON TABLE public.contracts_managers TO anon, authenticated;

DROP FUNCTION IF EXISTS public.fc_is_admin();

NOTIFY pgrst, 'reload schema';
COMMIT;
