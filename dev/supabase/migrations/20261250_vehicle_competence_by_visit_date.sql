-- ============================================================================
-- Migration: 20261250_vehicle_competence_by_visit_date.sql
-- A apuração mensal de transportes agrupava o Km pelo mês do LANÇAMENTO. Visita
-- de novembro lançada em dezembro contava em dezembro: custo/Km errado e veículo
-- "100% ocioso" no mês em que rodou. Agora vale o mês da VISITA (ov_started_at;
-- sem início, ov_created_at). Ociosidade mantém a competência informada.
--
-- Troca só essa expressão na definição ATUAL das 6 funções no banco (não recria
-- a partir de arquivo, para não desfazer correções posteriores).
--
-- Km já apropriado fica no mês em que foi apropriado: competências apropriadas e
-- fechadas não mudam e nada conta duas vezes. Se o rateio for estornado, o Km
-- passa para o mês da visita.
--
-- Recalcula as competências CALCULADAS afetadas (Km e mensalidade do contrato
-- vigente); APROPRIADAS e FECHADAS não são tocadas.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261250_vehicle_competence_by_visit_date_DOWN.sql
-- ============================================================================

BEGIN;

CREATE TEMP TABLE tmp_moved ON COMMIT DROP AS
SELECT x.vehicle_id, x.de, x.para
FROM (
    SELECT ovv.vehicle_id,
           date_trunc('month', COALESCE(ovv.created_at, ovs.ov_created_at))::date AS de,
           date_trunc('month', COALESCE(ovs.ov_started_at, ovs.ov_created_at, ovv.created_at))::date AS para
    FROM public.orders_visits_vehicles ovv
    JOIN public.orders_visits ovs ON ovs.id = ovv.ov_id
    WHERE NOT ovv.is_deleted
      AND ovv.cost_type IN ('odometer', 'rate')
      AND ovv.amount > 0
      AND NOT EXISTS (SELECT 1 FROM public.vehicles_rentals_allocations al WHERE al.ovv_id = ovv.id)
) x
WHERE x.de <> x.para;

DO $swap$
DECLARE
    v_old constant text := $x$COALESCE(ovv.created_at, ovs.ov_created_at)$x$;
    v_new constant text := $x$COALESCE(CASE WHEN ovv.cost_type = 'idle' THEN ovv.created_at END, (SELECT pe.reference_month::timestamp FROM public.vehicles_rentals_allocations al JOIN public.vehicles_rentals_periods pe ON pe.id = al.period_id WHERE al.ovv_id = ovv.id LIMIT 1), ovs.ov_started_at, ovs.ov_created_at, ovv.created_at)$x$;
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

DO $recalc$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT DISTINCT p.vehicle_id, p.reference_month, p.updated_user_id
        FROM tmp_moved m
        JOIN public.vehicles_rentals_periods p
          ON p.vehicle_id = m.vehicle_id AND p.reference_month IN (m.de, m.para)
        WHERE p.status = 'CALCULATED'
    LOOP
        PERFORM public.fc_vehicle_rental_calculate(r.vehicle_id, r.reference_month, r.updated_user_id);
    END LOOP;
END;
$recalc$;

COMMIT;

-- Conferência: 6 linhas, todas com ok = true.
SELECT p.proname AS funcao,
       position('ovs.ov_started_at, ovs.ov_created_at, ovv.created_at' IN pg_get_functiondef(p.oid)) > 0 AS ok
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN (
        'fc_vehicle_rental_summary', 'fc_vehicle_rental_detail', 'fc_vehicle_rental_calculate',
        'fc_vehicle_rental_allocate', 'fc_vehicle_rental_close', 'fc_vehicle_rental_revert'
  )
ORDER BY 1;
