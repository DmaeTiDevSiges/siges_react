-- Reverte 20261216_orders_daily_schedule_require_shift.sql.
-- Remove o gatilho e devolve a gravação da programação à versão de 20261110.
BEGIN;

DROP TRIGGER IF EXISTS trg_teams_shifts_calendar_require_shift ON public.teams_shifts_calendar;
DROP FUNCTION IF EXISTS public.fn_teams_shifts_calendar_require_shift();

CREATE OR REPLACE FUNCTION public.fn_orders_daily_schedule_save(
    p_contract_id BIGINT,
    p_date        DATE,
    p_items       JSONB
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id     BIGINT;
    v_schedule_id BIGINT;
    v_today       DATE := (timezone('America/Sao_Paulo', now()))::date;
    v_bad         RECORD;
BEGIN
    IF NOT public.fc_has_route_permission('orders_daily_schedule', 'create') THEN
        RAISE EXCEPTION 'Sem permissão para programar (criar) a programação diária.' USING ERRCODE = '42501';
    END IF;

    IF p_contract_id IS NULL OR p_date IS NULL THEN
        RAISE EXCEPTION 'Contrato e data são obrigatórios.' USING ERRCODE = '22023';
    END IF;

    IF p_date < v_today THEN
        RAISE EXCEPTION 'Dias passados são somente leitura.' USING ERRCODE = '22023';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Itens inválidos.' USING ERRCODE = '22023';
    END IF;

    SELECT u.id INTO v_user_id FROM public.users u WHERE u.uuid = auth.uid() LIMIT 1;

    -- Valida cada item contra a OS real.
    SELECT o.order_mask, i.order_id, o.contract_id, o.status_id, o.team_id, i.team_id AS item_team_id
      INTO v_bad
      FROM (
            SELECT (e.elem ->> 'order_id')::BIGINT AS order_id,
                   (e.elem ->> 'team_id')::BIGINT  AS team_id
              FROM jsonb_array_elements(p_items) AS e(elem)
           ) i
      LEFT JOIN public.orders o ON o.id = i.order_id
     WHERE o.id IS NULL
        OR o.contract_id IS DISTINCT FROM p_contract_id
        OR o.parent_id IS NULL
        OR o.status_id NOT IN (3, 4, 5, 6)
        OR o.team_id IS DISTINCT FROM i.team_id
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'OS % não pode ser programada nesta coluna (situação ou equipe mudou). Recarregue a tela.',
            COALESCE(v_bad.order_mask, v_bad.order_id::text)
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.orders_daily_schedules (contract_id, schedule_date, created_user_id, updated_user_id)
    VALUES (p_contract_id, p_date, v_user_id, v_user_id)
    ON CONFLICT (contract_id, schedule_date)
    DO UPDATE SET updated_user_id = EXCLUDED.updated_user_id,
                  updated_at      = timezone('America/Sao_Paulo', now())
    RETURNING id INTO v_schedule_id;

    -- Serializa gravações concorrentes do mesmo dia.
    PERFORM 1 FROM public.orders_daily_schedules WHERE id = v_schedule_id FOR UPDATE;

    DELETE FROM public.orders_daily_schedules_items WHERE schedule_id = v_schedule_id;

    INSERT INTO public.orders_daily_schedules_items (schedule_id, order_id, team_id, position)
    SELECT v_schedule_id,
           i.order_id,
           i.team_id,
           ROW_NUMBER() OVER (PARTITION BY i.team_id ORDER BY i.ord)
      FROM (
            SELECT (e.elem ->> 'order_id')::BIGINT AS order_id,
                   (e.elem ->> 'team_id')::BIGINT  AS team_id,
                   e.ord
              FROM jsonb_array_elements(p_items) WITH ORDINALITY AS e(elem, ord)
           ) i
    ON CONFLICT (schedule_id, order_id) DO NOTHING;

    RETURN v_schedule_id;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_orders_daily_schedule_save(BIGINT, DATE, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_orders_daily_schedule_save(BIGINT, DATE, JSONB) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
