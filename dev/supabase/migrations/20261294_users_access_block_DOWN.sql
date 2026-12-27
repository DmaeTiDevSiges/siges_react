-- Reverte a 20261294: inativar volta a não bloquear o login, e os bloqueios criados
-- por ela são desfeitos. Bloqueio feito por outro motivo (outra data) é preservado.
BEGIN;

DROP TRIGGER IF EXISTS trg_users_access_sync ON public.users;
DROP TRIGGER IF EXISTS trg_users_access_sync_insert ON public.users;
DROP TRIGGER IF EXISTS trg_users_access_guard_visit ON public.users;
DROP FUNCTION IF EXISTS public.fn_users_access_sync();
DROP FUNCTION IF EXISTS public.fn_users_access_guard_visit();
DROP FUNCTION IF EXISTS public.fn_users_access_apply(boolean);

UPDATE auth.users SET banned_until = NULL WHERE banned_until = '2999-12-31 00:00:00+00';

COMMIT;
