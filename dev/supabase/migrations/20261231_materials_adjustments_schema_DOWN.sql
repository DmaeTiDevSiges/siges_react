-- Reverte a 20261231 (reverter a 20261232 antes). APAGA o registro dos ajustes;
-- os saldos dos lotes ficam como estão. is_adjustment e colunas fifo_* permanecem
-- (há lotes que dependem delas); as funções voltam à versão anterior.
BEGIN;
CREATE OR REPLACE FUNCTION public.fn_stock_release(p_ovam_id bigint, p_quantity numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v_left numeric := p_quantity; v_back numeric;
BEGIN
    FOR r IN
        SELECT l.id, l.quantity, l.invoice_item_id, i.material_id, n.warehouse_id
          FROM public.orders_visits_assets_materials_lots l
          JOIN public.materials_invoices_items i ON i.id = l.invoice_item_id
          JOIN public.materials_invoices n ON n.id = i.invoice_id
         WHERE l.ovam_id = p_ovam_id
         ORDER BY l.id DESC
    LOOP
        EXIT WHEN v_left <= 0;
        v_back := LEAST(r.quantity, v_left);
        IF v_back = r.quantity THEN
            DELETE FROM public.orders_visits_assets_materials_lots WHERE id = r.id;
        ELSE
            UPDATE public.orders_visits_assets_materials_lots SET quantity = quantity - v_back WHERE id = r.id;
        END IF;
        UPDATE public.materials_invoices_items SET balance = balance + v_back WHERE id = r.invoice_item_id;
        PERFORM public.fn_stock_sync(r.warehouse_id, r.material_id);
        v_left := v_left - v_back;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.fn_stock_apply(p_ovam_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_row public.orders_visits_assets_materials%ROWTYPE;
    v_company bigint; v_catalog numeric;
    v_target numeric; v_used numeric; v_value numeric; v_take numeric; v_pending numeric;
    v_open boolean; r record;
    v_previous text := COALESCE(current_setting('siges.stock_sync', true), '');
BEGIN
    SELECT * INTO v_row FROM public.orders_visits_assets_materials WHERE id = p_ovam_id FOR UPDATE;
    IF NOT FOUND OR NOT v_row.stock_controlled THEN RETURN; END IF;
    PERFORM public.fn_stock_lock(ARRAY[v_row.material_id]);

    SELECT provider_company_id, COALESCE(price_unit, 0) INTO v_company, v_catalog
      FROM public.materials WHERE id = v_row.material_id;
    v_target := CASE WHEN COALESCE(v_row.is_deleted, false)
                       OR EXISTS (SELECT 1 FROM public.orders_visits v
                                    LEFT JOIN public.orders o ON o.id = v.o_id
                                   WHERE v.id = v_row.ov_id AND (COALESCE(v.is_canceled, false) OR o.status_id = 7))
                     THEN 0 ELSE GREATEST(COALESCE(v_row.amount, 0), 0) END;
    SELECT COALESCE(sum(quantity), 0) INTO v_used
      FROM public.orders_visits_assets_materials_lots WHERE ovam_id = p_ovam_id;

    IF v_used > v_target THEN
        PERFORM public.fn_stock_release(p_ovam_id, v_used - v_target);
        v_used := v_target;
    ELSIF v_used < v_target THEN
        FOR r IN
            SELECT i.id, i.balance, i.unit_price, n.warehouse_id
              FROM public.materials_invoices_items i
              JOIN public.materials_invoices n ON n.id = i.invoice_id
             WHERE i.material_id = v_row.material_id AND i.balance > 0
               AND n.status = 'finalized' AND n.provider_company_id = v_company
             ORDER BY n.is_opening DESC, n.issued_at, i.id
               FOR UPDATE OF i
        LOOP
            EXIT WHEN v_used >= v_target;
            v_take := LEAST(r.balance, v_target - v_used);
            INSERT INTO public.orders_visits_assets_materials_lots (ovam_id, invoice_item_id, quantity, unit_price)
            VALUES (p_ovam_id, r.id, v_take, r.unit_price);
            UPDATE public.materials_invoices_items SET balance = balance - v_take WHERE id = r.id;
            PERFORM public.fn_stock_sync(r.warehouse_id, v_row.material_id);
            v_used := v_used + v_take;
        END LOOP;
    END IF;

    v_pending := v_target - v_used;
    SELECT sum(quantity * unit_price) INTO v_value
      FROM public.orders_visits_assets_materials_lots WHERE ovam_id = p_ovam_id;
    SELECT NOT COALESCE(ov_is_filed, false) AND COALESCE(ov_costs_status, '') <> 'approved' INTO v_open
      FROM public.orders_visits WHERE id = v_row.ov_id;

    PERFORM set_config('siges.stock_sync', 'on', true);
    IF v_target > 0 AND v_value IS NOT NULL AND NOT v_row.is_price_manual AND COALESCE(v_open, true) THEN
        UPDATE public.orders_visits_assets_materials
           SET stock_pending_qty = v_pending,
               value_unit = (v_value + v_pending * v_catalog) / v_target
         WHERE id = p_ovam_id;
    ELSIF v_row.stock_pending_qty IS DISTINCT FROM v_pending THEN
        UPDATE public.orders_visits_assets_materials SET stock_pending_qty = v_pending WHERE id = p_ovam_id;
    END IF;
    PERFORM set_config('siges.stock_sync', v_previous, true);
END $$;

CREATE OR REPLACE FUNCTION public.fn_stock_refresh(p_warehouses integer[], p_materials bigint[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_material bigint; v_warehouse integer; v_price numeric;
BEGIN
    FOR v_material IN SELECT DISTINCT unnest(p_materials) ORDER BY 1 LOOP
        FOR v_warehouse IN SELECT DISTINCT unnest(p_warehouses) LOOP
            IF EXISTS (SELECT 1 FROM public.warehouses_materials
                        WHERE warehouse_id = v_warehouse AND material_id = v_material)
               OR EXISTS (SELECT 1 FROM public.materials_invoices_items i
                            JOIN public.materials_invoices n ON n.id = i.invoice_id
                           WHERE i.material_id = v_material AND n.warehouse_id = v_warehouse AND n.status = 'finalized') THEN
                PERFORM public.fn_stock_sync(v_warehouse, v_material);
            END IF;
        END LOOP;

        v_price := NULL;
        SELECT i.unit_price INTO v_price
          FROM public.materials_invoices_items i
          JOIN public.materials_invoices n ON n.id = i.invoice_id
         WHERE i.material_id = v_material AND n.status = 'finalized' AND NOT n.is_opening
         ORDER BY n.issued_at DESC, i.id DESC LIMIT 1;
        IF v_price IS NOT NULL THEN
            UPDATE public.materials SET price_unit = v_price WHERE id = v_material;
        END IF;

        PERFORM public.fn_stock_allocate_pending(v_material);
    END LOOP;
END $$;

DROP TABLE IF EXISTS public.materials_adjustments_lots, public.materials_adjustments;
DROP FUNCTION IF EXISTS public.fc_materials_adjustments_can(bigint, character varying),
    public.fc_stock_final_item(bigint), public.fc_stock_latest_item(bigint);
DELETE FROM public.cfg_profiles_access WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'materials_adjustments');
DELETE FROM public.cfg_routes WHERE route_key = 'materials_adjustments';
NOTIFY pgrst, 'reload schema';
COMMIT;
