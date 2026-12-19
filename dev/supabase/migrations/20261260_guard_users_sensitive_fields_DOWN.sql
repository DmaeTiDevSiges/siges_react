-- ============================================================================
-- DOWN de 20261260_guard_users_sensitive_fields.sql
-- Remove a trava. ATENÇÃO: reabre a escalada pelo próprio profile_id; use só se
-- a 20261260 quebrar algo em produção, e corrija em seguida.
-- ============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_guard_users_sensitive_fields ON public.users;
DROP FUNCTION IF EXISTS public.fn_guard_users_sensitive_fields();

NOTIFY pgrst, 'reload schema';

COMMIT;
