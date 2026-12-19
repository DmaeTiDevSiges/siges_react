-- Reverte 20261257: volta à policy única FOR ALL da 20261256.
BEGIN;

DROP POLICY IF EXISTS contracts_managers_insert ON public.contracts_managers;
DROP POLICY IF EXISTS contracts_managers_update ON public.contracts_managers;
DROP POLICY IF EXISTS contracts_managers_delete ON public.contracts_managers;

DROP POLICY IF EXISTS contracts_managers_write ON public.contracts_managers;
CREATE POLICY contracts_managers_write ON public.contracts_managers
    FOR ALL TO authenticated
    USING (public.fc_is_admin() OR public.fc_has_route_permission('contracts', 'edit'))
    WITH CHECK (public.fc_is_admin() OR public.fc_has_route_permission('contracts', 'edit'));

COMMIT;
