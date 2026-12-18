-- ==============================================================================
-- Reverte a 20261256_services_invoices.sql
-- ATENÇÃO: apaga as NFs de serviço e as associações. Os PDFs continuam no R2.
-- Antes, transformar em 'supplier' ou excluir os cadastros só de prestador.
-- ==============================================================================
BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.materials_suppliers WHERE supplier_type = 'service' AND NOT is_deleted) THEN
        RAISE EXCEPTION 'Há cadastros só de prestador de serviço: sem o tipo, eles apareceriam como fornecedores de material.';
    END IF;
END $$;

DROP TRIGGER IF EXISTS trg_ovs_invoice_balance ON public.orders_visits_services;
DROP TRIGGER IF EXISTS trg_ovs_invoice_release ON public.orders_visits_services;
DROP TRIGGER IF EXISTS trg_orders_visits_service_invoice_release ON public.orders_visits;
DROP TRIGGER IF EXISTS trg_orders_service_invoice_release ON public.orders;
DROP TRIGGER IF EXISTS trg_materials_invoices_supplier_type ON public.materials_invoices;
DROP TRIGGER IF EXISTS trg_materials_suppliers_guard ON public.materials_suppliers;

-- Políticas da 20261226.
DROP POLICY IF EXISTS "Suppliers: view" ON public.materials_suppliers;
DROP POLICY IF EXISTS "Suppliers: insert" ON public.materials_suppliers;
DROP POLICY IF EXISTS "Suppliers: update" ON public.materials_suppliers;
CREATE POLICY "Suppliers: view" ON public.materials_suppliers FOR SELECT TO authenticated
    USING (public.fc_materials_invoices_can(provider_company_id, 'view'));
CREATE POLICY "Suppliers: insert" ON public.materials_suppliers FOR INSERT TO authenticated
    WITH CHECK (public.fc_materials_invoices_can(provider_company_id, 'create'));
CREATE POLICY "Suppliers: update" ON public.materials_suppliers FOR UPDATE TO authenticated
    USING (public.fc_materials_invoices_can(provider_company_id, 'edit')
           OR public.fc_materials_invoices_can(provider_company_id, 'delete'))
    WITH CHECK (public.fc_materials_invoices_can(provider_company_id, 'edit')
           OR public.fc_materials_invoices_can(provider_company_id, 'delete'));

DROP FUNCTION IF EXISTS public.fn_visit_service_invoice_numbers(bigint), public.fn_visit_service_invoice_unlink(bigint),
    public.fn_visit_service_invoice_link(bigint, bigint), public.fc_visit_service_open(bigint),
    public.fn_services_invoice_cancel(bigint), public.fn_services_invoice_finalize(bigint),
    public.fn_services_invoice_save(bigint, jsonb), public.fn_supplier_add_type(bigint, text),
    public.fn_supplier_type_conflict(bigint, text, text), public.fc_services_invoice_used(bigint, bigint),
    public.fc_ovs_invoice_balance(), public.fc_service_invoices_release(),
    public.fc_materials_suppliers_guard(), public.fc_materials_invoices_supplier_type();
DROP TABLE IF EXISTS public.orders_visits_services_invoices, public.services_invoices;
DROP FUNCTION IF EXISTS public.fc_suppliers_can(bigint, text, character varying),
    public.fc_services_invoices_can(bigint, character varying);
ALTER TABLE public.materials_suppliers DROP COLUMN IF EXISTS supplier_type;

DELETE FROM public.cfg_profiles_access WHERE route_id IN (SELECT id FROM public.cfg_routes WHERE route_key = 'services_invoices');
DELETE FROM public.cfg_routes WHERE route_key = 'services_invoices';

NOTIFY pgrst, 'reload schema';
COMMIT;
