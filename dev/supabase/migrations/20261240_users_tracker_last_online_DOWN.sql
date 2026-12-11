DROP FUNCTION IF EXISTS public.fn_users_report_online();
ALTER TABLE public.users_tracker DROP COLUMN IF EXISTS last_online_at;
