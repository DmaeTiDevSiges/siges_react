-- Reverte 20261293_users_review_no_mobile.sql: volta às funções da 20261292.
-- ANTES: publique o app sem a opção "Não possui celular". DEPOIS: reiniciar o container rest.
-- ATENÇÃO: perde quem estava marcado e os eventos dessa opção; números retirados do cadastro não voltam.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.fn_users_review_board(bigint);
DROP FUNCTION IF EXISTS public.fn_users_review_save(bigint, bigint, bigint, boolean, text, date, time, time, boolean, text);

CREATE OR REPLACE FUNCTION public.fn_users_review_version(p_user_id bigint)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT md5(ROW(u.status_id, u.team_id, u.team_id_previous, u.vehicle_id, u.work_regime, u.shift_reference_date,
                   u.shift_start, u.shift_end, COALESCE(r.has_no_vehicle, false))::text)
      FROM public.users u
      LEFT JOIN public.users_reviews r ON r.user_id = u.id
     WHERE u.id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION public.fn_users_review_missing(p_user_id bigint)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT array_remove(ARRAY[
        CASE WHEN NOT COALESCE(t.is_available AND NOT COALESCE(t.is_deleted, false), false) THEN 'TEAM' END,
        CASE WHEN u.work_regime IS NULL THEN 'REGIME' END,
        CASE WHEN u.work_regime = '12X36' AND u.shift_reference_date IS NULL THEN 'REFERENCE' END,
        CASE WHEN u.shift_start IS NULL OR u.shift_end IS NULL OR u.shift_start = u.shift_end THEN 'SHIFT' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM public.users_mobile_verifications v
                               WHERE v.user_id = u.id AND v.mobile_digits = public.fn_mobile_digits(u.mobile)) THEN 'MOBILE' END,
        CASE WHEN COALESCE(u.is_team_leader, false) AND NOT COALESCE(r.has_no_vehicle, false)
              AND NOT public.fn_users_review_vehicle_ok(u.vehicle_id, COALESCE(t.company_id, u.company_id)) THEN 'VEHICLE' END
    ], NULL)
      FROM public.users u
      LEFT JOIN public.cfg_teams t ON t.id = u.team_id
      LEFT JOIN public.users_reviews r ON r.user_id = u.id
     WHERE u.id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION public.fn_users_review_board(p_company_id bigint DEFAULT NULL)
RETURNS TABLE(
    user_id bigint, user_uuid uuid, name text, img_file_path text, img_file_name text, status_id integer,
    is_team_leader boolean, is_admin boolean, is_self boolean, in_visit boolean,
    team_id bigint, home_team_id bigint, home_team_name text,
    vehicle_id bigint, vehicle_label text, vehicle_shared_with text[], has_no_vehicle boolean,
    mobile text, work_regime text, shift_reference_date date,
    shift_start time without time zone, shift_end time without time zone,
    missing text[], is_confirmed boolean, confirmed_at timestamp without time zone, confirmed_by_name text,
    version text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_company bigint := public.fn_users_review_company(p_company_id);
    v_self    bigint := (SELECT c.user_id FROM public.fn_users_caller() c);
    v_since   timestamp := timezone('America/Sao_Paulo', now()) - interval '30 days';
BEGIN
    RETURN QUERY
    WITH people AS (
        SELECT u.*, COALESCE(NULLIF(u.name_short, ''), u.name_full, u.email)::text AS label
          FROM public.users u
          LEFT JOIN public.cfg_teams t ON t.id = u.team_id
         WHERE COALESCE(t.company_id, u.company_id) = v_company
           AND NOT COALESCE(u.is_admin_super, false)
           AND u.status_id IN (1, 2, 3)
    )
    SELECT p.id, p.uuid, p.label, p.img_file_path::text, p.img_file_name::text, p.status_id::integer,
           COALESCE(p.is_team_leader, false), COALESCE(p.is_admin, false), p.id = v_self,
           COALESCE(p.is_ov_in_progress, false) OR COALESCE(p.ov_id_in_progress, 0) > 0,
           p.team_id, h.id, h.description::text,
           p.vehicle_id, concat_ws(' - ', v.plates, v.description),
           COALESCE((SELECT array_agg(o.label ORDER BY o.label) FROM people o
                      WHERE o.vehicle_id = p.vehicle_id AND o.id <> p.id AND o.status_id = 2), '{}'::text[]),
           COALESCE(r.has_no_vehicle, false),
           p.mobile::text, p.work_regime::text, p.shift_reference_date, p.shift_start, p.shift_end,
           public.fn_users_review_missing(p.id),
           p.status_id = 2 AND COALESCE(r.confirmed_at >= v_since, false),
           r.confirmed_at, COALESCE(NULLIF(cb.name_short, ''), cb.name_full)::text,
           public.fn_users_review_version(p.id)
      FROM people p
      LEFT JOIN public.cfg_teams h ON h.id = p.team_id_previous AND h.id <> p.team_id
      LEFT JOIN public.vehicles v ON v.id = p.vehicle_id
      LEFT JOIN public.users_reviews r ON r.user_id = p.id
      LEFT JOIN public.users cb ON cb.id = r.confirmed_by;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_users_review_save(
    p_user_id bigint, p_team_id bigint, p_vehicle_id bigint, p_has_no_vehicle boolean,
    p_work_regime text, p_shift_reference_date date,
    p_shift_start time without time zone, p_shift_end time without time zone, p_version text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user         public.users%ROWTYPE := public.fn_users_review_lock(p_user_id);
    v_team_changed boolean := p_team_id IS DISTINCT FROM v_user.team_id;
BEGIN
    PERFORM public.fn_users_review_check_version(p_user_id, p_version);
    IF p_work_regime IS NOT NULL AND p_work_regime NOT IN ('SEG_SEX', '12X36') THEN
        RAISE EXCEPTION 'Regime de trabalho inválido.' USING ERRCODE = '22023';
    END IF;
    IF p_vehicle_id IS NOT NULL AND COALESCE(p_has_no_vehicle, false) THEN
        RAISE EXCEPTION 'Escolha um veículo ou marque "Não usa veículo".' USING ERRCODE = '22023';
    END IF;
    IF v_team_changed THEN
        PERFORM public.fn_users_review_check_team(v_user, p_team_id);
    END IF;
    -- O já gravado pode ter ficado indisponível: vira pendência, sem impedir o resto.
    IF p_vehicle_id IS NOT NULL AND p_vehicle_id IS DISTINCT FROM v_user.vehicle_id
       AND NOT public.fn_users_review_vehicle_ok(p_vehicle_id,
               COALESCE((SELECT t.company_id FROM public.cfg_teams t WHERE t.id = v_user.team_id), v_user.company_id)) THEN
        RAISE EXCEPTION 'Este veículo não está disponível na empresa.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.users u
       SET team_id = p_team_id,
           team_id_previous = CASE WHEN v_team_changed THEN NULL ELSE u.team_id_previous END,
           vehicle_id = p_vehicle_id,
           work_regime = p_work_regime,
           shift_reference_date = CASE WHEN p_work_regime = '12X36' THEN p_shift_reference_date END,
           shift_start = p_shift_start,
           shift_end = p_shift_end
     WHERE u.id = p_user_id;

    INSERT INTO public.users_reviews AS r (user_id, has_no_vehicle)
    VALUES (p_user_id, COALESCE(p_has_no_vehicle, false))
    ON CONFLICT (user_id) DO UPDATE SET has_no_vehicle = EXCLUDED.has_no_vehicle;

    IF v_team_changed THEN
        PERFORM public.fn_users_review_log(p_user_id, 'TEAM', v_user.team_id::text, p_team_id::text);
    END IF;
    IF p_vehicle_id IS DISTINCT FROM v_user.vehicle_id THEN
        PERFORM public.fn_users_review_log(p_user_id, 'VEHICLE', v_user.vehicle_id::text, p_vehicle_id::text);
    END IF;
    RETURN public.fn_users_review_version(p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_users_review_board(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_users_review_save(bigint, bigint, bigint, boolean, text, date, time, time, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_users_review_board(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_users_review_save(bigint, bigint, bigint, boolean, text, date, time, time, text) TO authenticated;

DROP FUNCTION IF EXISTS public.fn_users_review_no_mobile(bigint);
DELETE FROM public.users_reviews_events WHERE event = 'NO_MOBILE';
ALTER TABLE public.users_reviews_events DROP CONSTRAINT IF EXISTS users_reviews_events_event_check;
ALTER TABLE public.users_reviews_events ADD CONSTRAINT users_reviews_events_event_check
    CHECK (event IN ('CONFIRMED', 'TEAM', 'VEHICLE', 'STATUS'));
ALTER TABLE public.users_reviews DROP COLUMN IF EXISTS has_no_mobile;
COMMIT;

NOTIFY pgrst, 'reload schema';
