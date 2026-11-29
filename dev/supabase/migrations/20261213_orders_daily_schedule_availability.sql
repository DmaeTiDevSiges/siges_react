-- ==============================================================================
-- Migration: 20261213_orders_daily_schedule_availability.sql
-- Programação Diária: turnos do dia por equipe avaliável (somente leitura).
--   Quem pode — can_view de 'orders_daily_schedule'.
--   month_filled — o departamento tem alguma marcação no mês da data.
-- Depende de 20261051 (calendário) e 20261110. Aplicar manualmente no SQL Editor.
-- Idempotente. Reverter: 20261213_orders_daily_schedule_availability_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_orders_daily_schedule_availability(
    p_department_id BIGINT,
    p_date          DATE
)
RETURNS TABLE (team_id BIGINT, shift_types TEXT[], month_filled BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_start  DATE := date_trunc('month', p_date)::date;
    v_filled BOOLEAN;
BEGIN
    IF NOT public.fc_has_route_permission('orders_daily_schedule', 'view') THEN
        RAISE EXCEPTION 'Sem permissão para consultar a disponibilidade.' USING ERRCODE = '42501';
    END IF;
    IF p_department_id IS NULL OR p_date IS NULL THEN
        RAISE EXCEPTION 'Departamento e data são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM public.teams_shifts_calendar c
          JOIN public.cfg_teams t ON t.id = c.team_id
         WHERE t.department_id = p_department_id
           AND t.is_evaluable IS TRUE
           AND c.shift_date >= v_start
           AND c.shift_date < (v_start + INTERVAL '1 month')::date
    ) INTO v_filled;

    RETURN QUERY
    SELECT t.id,
           COALESCE(array_agg(c.shift_type ORDER BY c.shift_type DESC) FILTER (WHERE c.shift_type IS NOT NULL), '{}'::text[]),
           v_filled
      FROM public.cfg_teams t
      LEFT JOIN public.teams_shifts_calendar c ON c.team_id = t.id AND c.shift_date = p_date
     WHERE t.department_id = p_department_id
       AND t.is_evaluable IS TRUE
     GROUP BY t.id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_orders_daily_schedule_availability(BIGINT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_daily_schedule_availability(BIGINT, DATE) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
