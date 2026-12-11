-- Restaura as versões anteriores (UPDATE incondicional) das 3 funções.
BEGIN;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_recalc_materials_value(p_ov_id BIGINT, p_asset_id BIGINT)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF p_ov_id IS NULL THEN RETURN; END IF;
    UPDATE public.orders_visits_assets
       SET materials_value = (SELECT COALESCE(SUM(value_total), 0) FROM public.orders_visits_assets_materials
                               WHERE ov_id = p_ov_id AND asset_id = p_asset_id AND is_deleted = false)
     WHERE ov_id = p_ov_id AND asset_id = p_asset_id;
    UPDATE public.orders_visits
       SET ov_materials_value = (SELECT COALESCE(SUM(materials_value), 0) FROM public.orders_visits_assets WHERE ov_id = p_ov_id)
     WHERE id = p_ov_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_services_update_services_value()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE target_ov_id bigint;
BEGIN
    IF TG_OP = 'DELETE' THEN target_ov_id := OLD.ov_id; ELSE target_ov_id := NEW.ov_id; END IF;
    UPDATE public.orders_visits
       SET ov_services_value = (SELECT COALESCE(SUM(value_total), 0) FROM public.orders_visits_services
                                 WHERE ov_id = target_ov_id AND is_deleted = false)
     WHERE id = target_ov_id;
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fc_orders_visits_vehicles_update_vehicles_value()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE target_ov_id bigint;
BEGIN
    IF TG_OP = 'DELETE' THEN target_ov_id := OLD.ov_id; ELSE target_ov_id := NEW.ov_id; END IF;
    UPDATE public.orders_visits
       SET ov_vehicles_value = (SELECT COALESCE(SUM(value_total), 0) FROM public.orders_visits_vehicles
                                 WHERE ov_id = target_ov_id AND cost_type IS DISTINCT FROM 'idle')
     WHERE id = target_ov_id;
    RETURN NULL;
END;
$$;

COMMIT;
