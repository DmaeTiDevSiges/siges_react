-- Presença (last_online) sai de public.users para public.users_tracker.
-- Motivo: users está na publication supabase_realtime; o ping de 3 min gerava
-- ~98 mil UPDATEs em users, cada um avaliado pelo realtime.list_changes para
-- todos os inscritos. users_tracker está fora do Realtime.
-- users.last_online e a view v_users ficam como estão (sem DROP).

ALTER TABLE public.users_tracker
    ADD COLUMN IF NOT EXISTS last_online_at timestamp without time zone;

COMMENT ON COLUMN public.users_tracker.last_online_at IS
    'Último ping de presença do app (hora local America/Sao_Paulo). Substitui users.last_online.';

CREATE OR REPLACE FUNCTION public.fn_users_report_online()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_user_id bigint;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN;
    END IF;

    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1;
    IF v_user_id IS NULL THEN
        RETURN;
    END IF;

    INSERT INTO public.users_tracker AS t (user_id, last_online_at)
    VALUES (v_user_id, timezone('America/Sao_Paulo', now()))
    ON CONFLICT (user_id) DO UPDATE SET last_online_at = EXCLUDED.last_online_at;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_users_report_online() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_users_report_online() TO authenticated, service_role;
