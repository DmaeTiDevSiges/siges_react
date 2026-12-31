-- ============================================================================
-- Reverte a 20261302: qualquer usuário logado volta a ler todas as posições.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS users_tracker_select ON public.users_tracker;
CREATE POLICY users_tracker_select ON public.users_tracker
    FOR SELECT TO authenticated USING (true);

COMMIT;
