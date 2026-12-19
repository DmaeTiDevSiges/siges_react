-- ============================================================================
-- Migration: 20261257_contracts_managers_policies_split.sql
-- Aplicar manualmente no SQL Editor do Supabase, depois da 20261256.
--
-- Linter do Supabase (multiple_permissive_policies): contracts_managers tinha
-- duas policies permissivas para SELECT do authenticated, porque a
-- contracts_managers_write era FOR ALL (que inclui SELECT). Toda leitura
-- avaliava também fc_is_admin()/fc_has_route_permission() sem necessidade.
--
-- Troca a FOR ALL por uma policy por comando de escrita. As regras não mudam:
--   - leitura: qualquer usuário logado (contracts_managers_select);
--   - escrita: administrador ou permissão de editar contratos.
--
-- Idempotente. Reverter: 20261257_contracts_managers_policies_split_DOWN.sql
-- Teste: 20261256_fix_gestores_empresa_TESTE.sql continua valendo.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS contracts_managers_write ON public.contracts_managers;

DROP POLICY IF EXISTS contracts_managers_insert ON public.contracts_managers;
CREATE POLICY contracts_managers_insert ON public.contracts_managers
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.fc_is_admin()) OR (SELECT public.fc_has_route_permission('contracts', 'edit')));

DROP POLICY IF EXISTS contracts_managers_update ON public.contracts_managers;
CREATE POLICY contracts_managers_update ON public.contracts_managers
    FOR UPDATE TO authenticated
    USING ((SELECT public.fc_is_admin()) OR (SELECT public.fc_has_route_permission('contracts', 'edit')))
    WITH CHECK ((SELECT public.fc_is_admin()) OR (SELECT public.fc_has_route_permission('contracts', 'edit')));

DROP POLICY IF EXISTS contracts_managers_delete ON public.contracts_managers;
CREATE POLICY contracts_managers_delete ON public.contracts_managers
    FOR DELETE TO authenticated
    USING ((SELECT public.fc_is_admin()) OR (SELECT public.fc_has_route_permission('contracts', 'edit')));

COMMIT;

-- Conferência: deve listar só select, insert, update e delete.
-- SELECT policyname, cmd FROM pg_policies
--  WHERE schemaname = 'public' AND tablename = 'contracts_managers' ORDER BY 1;
