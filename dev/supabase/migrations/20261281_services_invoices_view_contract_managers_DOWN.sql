-- Desfaz 20261281_services_invoices_view_contract_managers.sql
BEGIN;

DROP POLICY IF EXISTS "Service invoices: view" ON public.services_invoices;
CREATE POLICY "Service invoices: view" ON public.services_invoices FOR SELECT TO authenticated
    USING (public.fc_services_invoices_can(provider_company_id, 'view'));

DROP POLICY IF EXISTS "Suppliers: view" ON public.materials_suppliers;
CREATE POLICY "Suppliers: view" ON public.materials_suppliers FOR SELECT TO authenticated
    USING (public.fc_suppliers_can(provider_company_id, supplier_type, 'view'));

DROP FUNCTION IF EXISTS public.fc_services_invoices_can_read(bigint);

COMMIT;
