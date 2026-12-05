-- Reverte a 20261227: a baixa para. Saldos e apropriações já gravados ficam.
BEGIN;
DROP TRIGGER IF EXISTS trg_orders_stock_cancel ON public.orders;
DROP TRIGGER IF EXISTS trg_orders_visits_stock_cancel ON public.orders_visits;
DROP FUNCTION IF EXISTS public.fc_stock_reapply_on_cancel();
DROP TRIGGER IF EXISTS trg_ovam_stock_before_insert ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_ovam_stock_after_insert ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_ovam_stock_after_update ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_ovam_stock_before_delete ON public.orders_visits_assets_materials;
DROP TRIGGER IF EXISTS trg_ovam_stock_manual_price ON public.orders_visits_assets_materials;
DROP FUNCTION IF EXISTS public.fc_ovam_stock_before_insert(), public.fc_ovam_stock_after_write(),
    public.fc_ovam_stock_before_delete(), public.fc_ovam_stock_manual_price(),
    public.fn_stock_apply(bigint), public.fn_stock_release(bigint, numeric);
CREATE OR REPLACE FUNCTION public.fn_stock_allocate_pending(p_material_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    RETURN;
END $$;
DROP INDEX IF EXISTS public.idx_ovam_stock_pending;
ALTER TABLE public.orders_visits_assets_materials DROP COLUMN IF EXISTS stock_controlled;
NOTIFY pgrst, 'reload schema';
COMMIT;
