-- ==============================================================================
-- Migration: 20261214_orders_daily_schedule_set_shift.sql
-- Programação Diária: ligar/desligar TN e TE de uma equipe no card.
--
--   Quem pode  — can_view de 'orders_daily_schedule' (quem acessa a página).
--   Datas      — qualquer data (passada ou futura) de um mês aberto.
--   Recusa     — mês fechado e equipe não avaliável.
--   Grava      — teams_shifts_calendar (um turno por vez) e recalcula os totais da
--                equipe no mês em teams_shifts_records, como save_team_shifts_calendar.
--
-- Depende de 20261051 e 20261110. Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261214_orders_daily_schedule_set_shift_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_orders_daily_schedule_set_shift(
    p_team_id    BIGINT,
    p_date       DATE,
    p_shift_type TEXT,
    p_active     BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id    BIGINT;
    v_department BIGINT;
    v_month      DATE := date_trunc('month', p_date)::date;
    v_now        TIMESTAMP := timezone('America/Sao_Paulo', now());
    v_normal     INTEGER;
    v_extra      INTEGER;
BEGIN
    IF NOT public.fc_has_route_permission('orders_daily_schedule', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para alterar turnos.' USING ERRCODE = '42501';
    END IF;
    IF p_team_id IS NULL OR p_date IS NULL OR p_active IS NULL
       OR p_shift_type IS NULL OR p_shift_type NOT IN ('TN', 'TE') THEN
        RAISE EXCEPTION 'Informe equipe, data, turno (TN ou TE) e situação.' USING ERRCODE = '22023';
    END IF;

    -- Trava a linha da equipe: cliques simultâneos não deixam os totais errados.
    SELECT t.department_id INTO v_department
      FROM public.cfg_teams t
     WHERE t.id = p_team_id AND t.is_evaluable IS TRUE
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Equipe não avaliável.' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.teams_shifts_months m
         WHERE m.reference_month = v_month AND m.department_id = v_department
    ) THEN
        RAISE EXCEPTION 'Este mês está fechado e não pode mais ser editado' USING ERRCODE = '55000';
    END IF;

    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1;

    IF p_active THEN
        INSERT INTO public.teams_shifts_calendar (team_id, shift_date, shift_type, updated_by, updated_at)
        VALUES (p_team_id, p_date, p_shift_type, v_user_id, v_now)
        ON CONFLICT (team_id, shift_date, shift_type) DO NOTHING;
    ELSE
        DELETE FROM public.teams_shifts_calendar
         WHERE team_id = p_team_id AND shift_date = p_date AND shift_type = p_shift_type;
    END IF;

    SELECT count(*) FILTER (WHERE c.shift_type = 'TN'),
           count(*) FILTER (WHERE c.shift_type = 'TE')
      INTO v_normal, v_extra
      FROM public.teams_shifts_calendar c
     WHERE c.team_id = p_team_id
       AND c.shift_date >= v_month
       AND c.shift_date < (v_month + INTERVAL '1 month')::date;

    INSERT INTO public.teams_shifts_records (
        team_id, reference_month, normal_shifts, extra_shifts, created_by, updated_by, updated_at
    )
    VALUES (p_team_id, v_month, v_normal, v_extra, v_user_id, v_user_id, v_now)
    ON CONFLICT (team_id, reference_month) DO UPDATE
       SET normal_shifts = EXCLUDED.normal_shifts,
           extra_shifts = EXCLUDED.extra_shifts,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at;

    DELETE FROM public.teams_shifts_records r
     WHERE r.team_id = p_team_id
       AND r.reference_month = v_month
       AND r.normal_shifts = 0
       AND r.extra_shifts = 0
       AND r.note IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_orders_daily_schedule_set_shift(BIGINT, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_daily_schedule_set_shift(BIGINT, DATE, TEXT, BOOLEAN) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
