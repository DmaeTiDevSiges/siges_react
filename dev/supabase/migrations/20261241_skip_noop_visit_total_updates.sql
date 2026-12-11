-- ==============================================================================
-- Migration: 20261241_skip_noop_visit_total_updates.sql
-- Os gatilhos que recalculam os totais da visita faziam UPDATE em orders_visits
-- (e em orders_visits_assets) MESMO quando o total não mudava. No Postgres um
-- UPDATE sem mudança de valor ainda grava nova versão da linha e gera WAL, então
-- cada edição de serviço/veículo/material emitia um evento de Realtime em
-- orders_visits para todos os inscritos (43 mil UPDATEs em orders_visits).
--
-- O que faz (CREATE OR REPLACE, sem DROP; os gatilhos continuam ligados):
--   • fc_orders_visits_recalc_materials_value: só grava se o valor mudou.
--   • fc_orders_visits_services_update_services_value: idem (ov_services_value).
--   • fc_orders_visits_vehicles_update_vehicles_value: idem (ov_vehicles_value),
--     mantendo a exclusão de cost_type = 'idle' da 20261021.
-- A conta de cada total é exatamente a mesma de antes.
--
-- Idempotente. Reverter: 20261241_skip_noop_visit_total_updates_DOWN.sql
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_recalc_materials_value(p_ov_id BIGINT, p_asset_id BIGINT)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_asset_total numeric;
BEGIN
    IF p_ov_id IS NULL THEN
        RETURN;
    END IF;

    SELECT COALESCE(SUM(value_total), 0) INTO v_asset_total
      FROM public.orders_visits_assets_materials
     WHERE ov_id = p_ov_id
       AND asset_id = p_asset_id
       AND is_deleted = false;

    UPDATE public.orders_visits_assets
       SET materials_value = v_asset_total
     WHERE ov_id = p_ov_id
       AND asset_id = p_asset_id
       AND materials_value IS DISTINCT FROM v_asset_total;

    UPDATE public.orders_visits ov
       SET ov_materials_value = s.total
      FROM (
          SELECT COALESCE(SUM(materials_value), 0) AS total
            FROM public.orders_visits_assets
           WHERE ov_id = p_ov_id
      ) s
     WHERE ov.id = p_ov_id
       AND ov.ov_materials_value IS DISTINCT FROM s.total;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_services_update_services_value()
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

    SELECT COALESCE(SUM(value_total), 0) INTO v_total
      FROM public.orders_visits_services
     WHERE ov_id = target_ov_id
       AND is_deleted = false;

    UPDATE public.orders_visits
       SET ov_services_value = v_total
     WHERE id = target_ov_id
       AND ov_services_value IS DISTINCT FROM v_total;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$;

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

    -- Soma exceto ociosidade (mesma regra da 20261021_vehicle_idle_record)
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

COMMIT;
