-- ==============================================================================
-- Migration: 20261238_guard_vehicle_single_line_per_visit.sql
-- Uma única linha de Km (cost_type odometer/rate) por veículo em cada visita.
-- Linhas de aluguel, custo variável e ociosidade não entram na regra.
-- Trigger (e não índice único) porque há duplicadas antigas: elas continuam
-- editáveis; só a criação/restauração/troca de uma segunda linha é recusada.
-- Aplicar manualmente no SQL Editor. Idempotente.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_vehicles_single_line_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.cost_type NOT IN ('odometer', 'rate') OR COALESCE(NEW.is_deleted, false) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.ov_id      IS NOT DISTINCT FROM OLD.ov_id
       AND NEW.vehicle_id IS NOT DISTINCT FROM OLD.vehicle_id
       AND NEW.is_deleted IS NOT DISTINCT FROM OLD.is_deleted THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('ovv_unico'), NEW.ov_id::int);

    -- Reenvio da fila offline: deixa o índice único de offline_uuid responder
    -- (23505), que o app trata como "já gravado".
    IF TG_OP = 'INSERT' AND NEW.offline_uuid IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.orders_visits_vehicles o WHERE o.offline_uuid = NEW.offline_uuid
    ) THEN
        RETURN NEW;
    END IF;

    IF EXISTS (
        SELECT 1
          FROM public.orders_visits_vehicles o
         WHERE o.ov_id = NEW.ov_id
           AND o.vehicle_id = NEW.vehicle_id
           AND o.id IS DISTINCT FROM NEW.id
           AND o.cost_type IN ('odometer', 'rate')
           AND COALESCE(o.is_deleted, false) = false
    ) THEN
        RAISE EXCEPTION 'Veículo já adicionado a esta visita.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_visits_vehicles_single_line_guard ON public.orders_visits_vehicles;
CREATE TRIGGER trg_orders_visits_vehicles_single_line_guard
    BEFORE INSERT OR UPDATE ON public.orders_visits_vehicles
    FOR EACH ROW EXECUTE FUNCTION public.fc_orders_visits_vehicles_single_line_guard();

COMMIT;

-- Somente leitura: duplicadas já gravadas (não são alteradas por esta migration).
SELECT v.ov_mask, o.ov_id, o.vehicle_id, count(*) AS linhas,
       string_agg(o.id::text || ' (' || COALESCE(o.recorder_start, 0) || '-' || COALESCE(o.recorder_end, 0) || ')', ', ' ORDER BY o.id) AS lancamentos
  FROM public.orders_visits_vehicles o
  JOIN public.orders_visits v ON v.id = o.ov_id
 WHERE o.cost_type IN ('odometer', 'rate')
   AND NOT COALESCE(o.is_deleted, false) AND NOT COALESCE(v.is_deleted, false)
 GROUP BY v.ov_mask, o.ov_id, o.vehicle_id
HAVING count(*) > 1
 ORDER BY o.ov_id, o.vehicle_id;
