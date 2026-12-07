-- ==============================================================================
-- Migration: 20261237_guard_vehicle_km_overlap.sql
-- Km de veículo na visita: recusa faixa que cruza outra já lançada para o mesmo
-- veículo (encostar no limite pode). Só valida quando Km/veículo/restauração
-- mudam, então sobreposições antigas não travam outras edições.
-- Mesma regra de vehicleRentalService.findVehicleKmConflict.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_vehicles_km_overlap_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_start bigint := NULLIF(GREATEST(COALESCE(NEW.recorder_start, 0), 0), 0);
    v_end   bigint := NULLIF(GREATEST(COALESCE(NEW.recorder_end, 0), 0), 0);
    v_other record;
BEGIN
    IF NEW.cost_type <> 'odometer' OR COALESCE(NEW.is_deleted, false) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.recorder_start IS NOT DISTINCT FROM OLD.recorder_start
       AND NEW.recorder_end   IS NOT DISTINCT FROM OLD.recorder_end
       AND NEW.vehicle_id     IS NOT DISTINCT FROM OLD.vehicle_id
       AND NEW.is_deleted     IS NOT DISTINCT FROM OLD.is_deleted THEN
        RETURN NEW;
    END IF;
    -- Apagar Km é sempre aceito, mesmo havendo sobreposição antiga.
    IF TG_OP = 'UPDATE'
       AND NEW.vehicle_id IS NOT DISTINCT FROM OLD.vehicle_id
       AND NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted
       AND (v_start IS NULL OR NEW.recorder_start IS NOT DISTINCT FROM OLD.recorder_start)
       AND (v_end   IS NULL OR NEW.recorder_end   IS NOT DISTINCT FROM OLD.recorder_end) THEN
        RETURN NEW;
    END IF;
    IF v_start IS NULL AND v_end IS NULL THEN
        RETURN NEW;
    END IF;

    -- Serializa lançamentos simultâneos do mesmo veículo.
    PERFORM pg_advisory_xact_lock(hashtext('ovv_km'), NEW.vehicle_id::int);

    -- LEAST/GREATEST ignoram NULL: com um só campo, a faixa vira o próprio ponto.
    SELECT o.recorder_start, o.recorder_end, v.ov_mask
      INTO v_other
      FROM public.orders_visits_vehicles o
      JOIN public.orders_visits v ON v.id = o.ov_id
     WHERE o.vehicle_id = NEW.vehicle_id
       AND o.id IS DISTINCT FROM NEW.id
       AND COALESCE(o.is_deleted, false) = false
       AND COALESCE(v.is_deleted, false) = false
       AND o.recorder_start > 0
       AND o.recorder_end > o.recorder_start
       AND o.recorder_start < GREATEST(v_start, v_end)
       AND o.recorder_end   > LEAST(v_start, v_end)
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'Faixa ocupada: %–% (visita %)',
            replace(to_char(v_other.recorder_start, 'FM999,999,999,990'), ',', '.'),
            replace(to_char(v_other.recorder_end, 'FM999,999,999,990'), ',', '.'),
            COALESCE(v_other.ov_mask, '-');
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_visits_vehicles_km_overlap_guard ON public.orders_visits_vehicles;
CREATE TRIGGER trg_orders_visits_vehicles_km_overlap_guard
    BEFORE INSERT OR UPDATE ON public.orders_visits_vehicles
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_visits_vehicles_km_overlap_guard();

COMMIT;

-- Somente leitura: sobreposições já gravadas (não são corrigidas por esta migration).
SELECT a.vehicle_id,
       va.ov_mask AS visita_a, a.recorder_start AS inicio_a, a.recorder_end AS fim_a,
       vb.ov_mask AS visita_b, b.recorder_start AS inicio_b, b.recorder_end AS fim_b
  FROM public.orders_visits_vehicles a
  JOIN public.orders_visits_vehicles b ON b.vehicle_id = a.vehicle_id AND b.id > a.id
  JOIN public.orders_visits va ON va.id = a.ov_id
  JOIN public.orders_visits vb ON vb.id = b.ov_id
 WHERE NOT COALESCE(a.is_deleted, false) AND NOT COALESCE(b.is_deleted, false)
   AND NOT COALESCE(va.is_deleted, false) AND NOT COALESCE(vb.is_deleted, false)
   AND a.recorder_start > 0 AND a.recorder_end > a.recorder_start
   AND b.recorder_start > 0 AND b.recorder_end > b.recorder_start
   AND a.recorder_start < b.recorder_end AND a.recorder_end > b.recorder_start
 ORDER BY a.vehicle_id, a.recorder_start;
