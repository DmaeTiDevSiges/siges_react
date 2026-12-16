-- Reverte 20261250: a competência volta a ser o mês do lançamento.
-- Competências calculadas precisam ser recalculadas (Simular/Confirmar) depois.
BEGIN;

DO $swap$
DECLARE
    v_old constant text := $x$COALESCE(CASE WHEN ovv.cost_type = 'idle' THEN ovv.created_at END, (SELECT pe.reference_month::timestamp FROM public.vehicles_rentals_allocations al JOIN public.vehicles_rentals_periods pe ON pe.id = al.period_id WHERE al.ovv_id = ovv.id LIMIT 1), ovs.ov_started_at, ovs.ov_created_at, ovv.created_at)$x$;
    v_new constant text := $x$COALESCE(ovv.created_at, ovs.ov_created_at)$x$;
    v_name text;
    v_def text;
BEGIN
    FOREACH v_name IN ARRAY ARRAY[
        'fc_vehicle_rental_summary', 'fc_vehicle_rental_detail', 'fc_vehicle_rental_calculate',
        'fc_vehicle_rental_allocate', 'fc_vehicle_rental_close', 'fc_vehicle_rental_revert'
    ] LOOP
        SELECT pg_get_functiondef(p.oid) INTO STRICT v_def
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_name;

        IF position(v_old IN v_def) > 0 THEN
            EXECUTE replace(v_def, v_old, v_new);
        ELSIF position(v_new IN v_def) = 0 THEN
            RAISE EXCEPTION 'Função % fora do formato esperado: nada foi alterado.', v_name;
        END IF;
    END LOOP;
END;
$swap$;

COMMIT;
