-- ============================================================================
-- DOWN de 20261261_admin_create_auth_user.sql
-- Remove a função. O app novo deixa de cadastrar usuários: antes de rodar,
-- volte o app para a versão com auth.signUp e REABRA o cadastro público
-- (GOTRUE_DISABLE_SIGNUP=false) — o que reabre a falha de segurança.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fc_admin_create_auth_user(text, text, text);

NOTIFY pgrst, 'reload schema';

COMMIT;
