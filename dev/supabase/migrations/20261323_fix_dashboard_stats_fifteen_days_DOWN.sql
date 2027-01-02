-- Reverte a 20261323: a contagem de "8-15 dias" volta a ficar zerada.
DO $mig$
DECLARE
    v_def text := pg_get_functiondef(
        'public.fn_orders_dashboard_stats(jsonb, jsonb, jsonb, boolean, date, date, boolean)'::regprocedure);
BEGIN
    EXECUTE replace(v_def, 'AS "fifteenDays"', 'AS fifteenDays');
END
$mig$;
