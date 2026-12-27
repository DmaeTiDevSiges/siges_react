-- Reverte 20261292_users_review.sql.
-- ANTES: publique o app sem a tela "Revisão da equipe".
-- ATENÇÃO: perde as confirmações e o histórico. Equipe, veículo, regime e situação continuam no cadastro.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS trg_users_review_log_status ON public.users;
DROP FUNCTION IF EXISTS public.fn_users_review_log_status();
DROP FUNCTION IF EXISTS public.fn_users_review_inactivate(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_activate(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_confirm(bigint[]);
DROP FUNCTION IF EXISTS public.fn_users_review_mark(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_save(bigint, bigint, bigint, boolean, text, date, time, time, text);
DROP FUNCTION IF EXISTS public.fn_users_review_move(bigint, bigint, text);
DROP FUNCTION IF EXISTS public.fn_users_review_board(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_teams(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_missing(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_vehicle_ok(bigint, bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_check_team(public.users, bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_check_version(bigint, text);
DROP FUNCTION IF EXISTS public.fn_users_review_version(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_log(bigint, text, text, text);
DROP FUNCTION IF EXISTS public.fn_users_review_lock(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_company(bigint);
DROP TABLE IF EXISTS public.users_reviews_events;
DROP TABLE IF EXISTS public.users_reviews;
COMMIT;
NOTIFY pgrst, 'reload schema';
