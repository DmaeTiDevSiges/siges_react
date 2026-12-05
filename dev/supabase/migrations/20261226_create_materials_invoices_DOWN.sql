-- Reverte a 20261226 (reverter a 20261227 antes). APAGA fornecedores, notas e lotes.
-- warehouses_materials mantém os saldos atuais.
BEGIN;
DROP TRIGGER IF EXISTS trg_warehouses_materials_stock_insert ON public.warehouses_materials;
DROP TRIGGER IF EXISTS trg_warehouses_materials_stock_update ON public.warehouses_materials;
DROP TRIGGER IF EXISTS trg_cfg_companies_purchase_flow ON public.cfg_companies;
DROP TRIGGER IF EXISTS trg_cfg_companies_open_stock ON public.cfg_companies;
DROP FUNCTION IF EXISTS public.fc_warehouses_materials_stock_guard(),
    public.fc_cfg_companies_purchase_flow(), public.fc_cfg_companies_open_stock(),
    public.fn_materials_invoice_save(bigint, jsonb), public.fn_materials_invoice_finalize(bigint),
    public.fn_materials_invoice_cancel(bigint), public.fn_stock_refresh(integer[], bigint[]),
    public.fn_stock_lock(bigint[]), public.fn_stock_open_company(bigint),
    public.fn_stock_open_balances(bigint, bigint), public.fn_stock_open_lot(bigint, integer, bigint, numeric, numeric),
    public.fn_stock_allocate_pending(bigint), public.fn_stock_sync(integer, bigint),
    public.fc_stock_is_controlled(bigint), public.fc_stock_is_direct(bigint);
DROP TABLE IF EXISTS public.orders_visits_assets_materials_lots, public.materials_invoices_items,
    public.materials_invoices, public.materials_suppliers;
DROP FUNCTION IF EXISTS public.fc_materials_invoices_can(bigint, character varying);
ALTER TABLE public.orders_visits_assets_materials
    DROP COLUMN IF EXISTS stock_pending_qty, DROP COLUMN IF EXISTS is_price_manual;
-- v_companies e cfg_companies.purchase_flow ficam: remover exigiria recriar a view,
-- e a coluna sozinha não altera comportamento.
DELETE FROM public.cfg_profiles_access WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'materials_invoices');
DELETE FROM public.cfg_routes WHERE route_key = 'materials_invoices';
NOTIFY pgrst, 'reload schema';
COMMIT;
