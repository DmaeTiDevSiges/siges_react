-- Reverte 20261251: a ociosidade volta a ficar fora do total da visita.
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_vehicles_update_vehicles_value()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
    target_ov_id bigint;
    v_total numeric;
BEGIN
    IF TG_OP = 'DELETE' THEN
        target_ov_id := OLD.ov_id;
    ELSE
        target_ov_id := NEW.ov_id;
    END IF;

    -- Soma exceto ociosidade ('idle')
    SELECT COALESCE(SUM(value_total), 0) INTO v_total
      FROM public.orders_visits_vehicles
     WHERE ov_id = target_ov_id
       AND cost_type IS DISTINCT FROM 'idle';

    UPDATE public.orders_visits
       SET ov_vehicles_value = v_total
     WHERE id = target_ov_id
       AND ov_vehicles_value IS DISTINCT FROM v_total;

    RETURN NULL;
END;
$$;

UPDATE public.orders_visits ov
   SET ov_vehicles_value = s.total
  FROM (
      SELECT ov_id, COALESCE(SUM(value_total) FILTER (WHERE cost_type IS DISTINCT FROM 'idle'), 0) AS total
        FROM public.orders_visits_vehicles
       GROUP BY ov_id
      HAVING bool_or(cost_type = 'idle' AND NOT is_deleted)
  ) s
 WHERE ov.id = s.ov_id
   AND ov.ov_vehicles_value IS DISTINCT FROM s.total;

COMMIT;
