-- ==============================================================================
-- Migration: 20261227_trg_materials_stock_consumption.sql
-- Plano: docs/superpowers/plans/2026-12-04-controle-estoque-nf.md (Task 3)
-- Aplicar manualmente no SQL Editor logo APÓS a 20261226. Idempotente.
--
-- Baixa PEPS pelos materiais lançados nos ativos das visitas. A regra fica no
-- banco para valer também na sincronização offline, na cópia de relatório e em
-- importações. Lançamentos anteriores ao controle nunca são alterados.
-- Reverter: 20261227_trg_materials_stock_consumption_DOWN.sql
-- ==============================================================================
BEGIN;

-- Marcado na inclusão: só lançamentos nascidos com o material já controlado.
ALTER TABLE public.orders_visits_assets_materials
    ADD COLUMN IF NOT EXISTS stock_controlled boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_ovam_stock_pending
    ON public.orders_visits_assets_materials (material_id) WHERE stock_pending_qty > 0;

-- Devolve p_quantity do lançamento, da apropriação mais recente para a antiga.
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

CREATE OR REPLACE FUNCTION public.fn_stock_allocate_pending(p_material_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint;
BEGIN
    -- Pela ordem de inclusão (created_at nem sempre é preenchido). Linha em edição por outra
    -- transação é pulada (o gatilho dela a resolve): esperar aqui causaria deadlock.
    FOR v_id IN SELECT id FROM public.orders_visits_assets_materials
                 WHERE material_id = p_material_id AND stock_pending_qty > 0 AND NOT COALESCE(is_deleted, false)
                 ORDER BY id
                 FOR UPDATE SKIP LOCKED LOOP
        PERFORM public.fn_stock_apply(v_id);
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.fc_ovam_stock_before_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    NEW.stock_controlled := public.fc_stock_is_controlled(NEW.material_id);
    NEW.stock_pending_qty := 0;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.fc_ovam_stock_after_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF NOT NEW.stock_controlled THEN RETURN NULL; END IF;
    IF TG_OP = 'UPDATE' AND NEW.material_id <> OLD.material_id THEN
        PERFORM public.fn_stock_lock(ARRAY[OLD.material_id, NEW.material_id]);
        PERFORM public.fn_stock_release(NEW.id, OLD.amount);
    END IF;
    PERFORM public.fn_stock_apply(NEW.id);
    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.fc_ovam_stock_before_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_used numeric;
BEGIN
    SELECT sum(quantity) INTO v_used FROM public.orders_visits_assets_materials_lots WHERE ovam_id = OLD.id;
    IF v_used IS NOT NULL THEN
        PERFORM public.fn_stock_lock(ARRAY[OLD.material_id]);
        PERFORM public.fn_stock_release(OLD.id, v_used);
    END IF;
    RETURN OLD;
END $$;

-- Cancelar (ou reativar) a OS ou a visita devolve (ou volta a baixar) o estoque.
CREATE OR REPLACE FUNCTION public.fc_stock_reapply_on_cancel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint;
BEGIN
    FOR v_id IN
        SELECT l.id FROM public.orders_visits_assets_materials l
          JOIN public.orders_visits v ON v.id = l.ov_id
         WHERE l.stock_controlled
           AND CASE WHEN TG_TABLE_NAME = 'orders' THEN v.o_id = NEW.id ELSE v.id = NEW.id END
         ORDER BY l.material_id, l.id
    LOOP
        PERFORM public.fn_stock_apply(v_id);
    END LOOP;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_orders_stock_cancel ON public.orders;
CREATE TRIGGER trg_orders_stock_cancel AFTER UPDATE OF status_id ON public.orders
    FOR EACH ROW WHEN ((OLD.status_id = 7) IS DISTINCT FROM (NEW.status_id = 7))
    EXECUTE FUNCTION public.fc_stock_reapply_on_cancel();
DROP TRIGGER IF EXISTS trg_orders_visits_stock_cancel ON public.orders_visits;
CREATE TRIGGER trg_orders_visits_stock_cancel AFTER UPDATE OF is_canceled ON public.orders_visits
    FOR EACH ROW WHEN (OLD.is_canceled IS DISTINCT FROM NEW.is_canceled)
    EXECUTE FUNCTION public.fc_stock_reapply_on_cancel();

-- Valor digitado por alguém passa a valer; a baixa não o sobrescreve.
CREATE OR REPLACE FUNCTION public.fc_ovam_stock_manual_price()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF OLD.stock_controlled
       AND COALESCE(current_setting('siges.stock_sync', true), '') <> 'on'
       AND round(COALESCE(NEW.value_unit, 0), 4) <> round(COALESCE(OLD.value_unit, 0), 4) THEN
        NEW.is_price_manual := true;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_ovam_stock_before_insert ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_ovam_stock_before_insert BEFORE INSERT ON public.orders_visits_assets_materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_ovam_stock_before_insert();
DROP TRIGGER IF EXISTS trg_ovam_stock_after_insert ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_ovam_stock_after_insert AFTER INSERT ON public.orders_visits_assets_materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_ovam_stock_after_write();
DROP TRIGGER IF EXISTS trg_ovam_stock_after_update ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_ovam_stock_after_update AFTER UPDATE OF amount, material_id, is_deleted ON public.orders_visits_assets_materials
    FOR EACH ROW WHEN (NEW.amount IS DISTINCT FROM OLD.amount
                       OR NEW.material_id IS DISTINCT FROM OLD.material_id
                       OR NEW.is_deleted IS DISTINCT FROM OLD.is_deleted)
    EXECUTE FUNCTION public.fc_ovam_stock_after_write();
DROP TRIGGER IF EXISTS trg_ovam_stock_before_delete ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_ovam_stock_before_delete BEFORE DELETE ON public.orders_visits_assets_materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_ovam_stock_before_delete();
-- Nome antes de "trg_orders_…_update_value_total" não importa: só marca a linha.
DROP TRIGGER IF EXISTS trg_ovam_stock_manual_price ON public.orders_visits_assets_materials;
CREATE TRIGGER trg_ovam_stock_manual_price BEFORE UPDATE OF value_unit ON public.orders_visits_assets_materials
    FOR EACH ROW EXECUTE FUNCTION public.fc_ovam_stock_manual_price();

REVOKE ALL ON FUNCTION public.fn_stock_release(bigint, numeric), public.fn_stock_apply(bigint),
    public.fn_stock_allocate_pending(bigint), public.fc_ovam_stock_before_insert(),
    public.fc_ovam_stock_after_write(), public.fc_ovam_stock_before_delete(),
    public.fc_ovam_stock_manual_price(), public.fc_stock_reapply_on_cancel()
    FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
