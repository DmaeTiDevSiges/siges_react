-- ============================================================================
-- Migration: 20261251_idle_in_visit_total.sql
-- A ociosidade (cost_type = 'idle') passa a compor o transporte e o total da
-- visita: cartões, PDF, Excel e o total da OS leem ov_vehicles_value, que a
-- excluía desde a 20261021.
--
-- Recalcula só as visitas que têm ociosidade registrada; total da visita e
-- rateio por ativo acompanham pelos gatilhos existentes. O valor já aprovado no
-- financeiro (ov_costs_approved_*) não muda.
--
-- Aplicar manualmente no SQL Editor. Idempotente.
-- Reverter: 20261251_idle_in_visit_total_DOWN.sql
-- ============================================================================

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

    -- Todas as linhas, inclusive a ociosidade ('idle')
    SELECT COALESCE(SUM(value_total), 0) INTO v_total
      FROM public.orders_visits_vehicles
     WHERE ov_id = target_ov_id;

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
      SELECT ov_id, COALESCE(SUM(value_total), 0) AS total
        FROM public.orders_visits_vehicles
       GROUP BY ov_id
      HAVING bool_or(cost_type = 'idle' AND NOT is_deleted)
  ) s
 WHERE ov.id = s.ov_id
   AND ov.ov_vehicles_value IS DISTINCT FROM s.total;

COMMIT;

-- Conferência: visitas com ociosidade e o novo total de transporte.
SELECT ov.id AS visita, ov.ov_mask, ov.ov_vehicles_value AS transporte, ov.ov_total_value AS total
  FROM public.orders_visits ov
 WHERE EXISTS (
     SELECT 1 FROM public.orders_visits_vehicles v
      WHERE v.ov_id = ov.id AND v.cost_type = 'idle' AND NOT v.is_deleted
 )
 ORDER BY ov.id;
