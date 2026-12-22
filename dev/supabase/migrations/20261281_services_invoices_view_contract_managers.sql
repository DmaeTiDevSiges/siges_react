-- ============================================================================
-- Migration: 20261281_services_invoices_view_contract_managers.sql
-- Depende de: 20261256_services_invoices.sql
-- A tela Serviços Terceiros oferece no filtro "Empresa" as prestadoras dos
-- contratos em que o usuário é manager ou viewer, mas a RLS só liberava as NFs
-- da própria empresa: o usuário da contratante (company_id = 1) via a lista vazia.
-- Passa a ler (só ler) as NFs de serviço e os prestadores dessas empresas quem
-- tem a permissão de visualizar NFs de serviço e é manager/viewer de um contrato
-- ativo da prestadora. fc_services_invoices_can não muda: ela também trava
-- associar/desassociar NF na visita, que continua só para a própria empresa.
-- Aplicar no SQL Editor e reiniciar o container rest.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fc_services_invoices_can_read(p_company_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT public.fc_services_invoices_can(p_company_id, 'view')
        OR (public.fc_has_route_permission('services_invoices', 'view')
            AND EXISTS (SELECT 1
                          FROM public.users u
                          JOIN public.contracts_managers m ON m.manager_id = u.id
                          JOIN public.contracts c ON c.id = m.contract_id
                         WHERE u.uuid = auth.uid()
                           AND lower(m.role) IN ('manager', 'viewer')
                           AND NOT COALESCE(m.is_deleted, false)
                           AND NOT COALESCE(c.is_deleted, false)
                           AND c.provider_company_id = p_company_id));
$$;
REVOKE ALL ON FUNCTION public.fc_services_invoices_can_read(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fc_services_invoices_can_read(bigint) TO authenticated;

DROP POLICY IF EXISTS "Service invoices: view" ON public.services_invoices;
CREATE POLICY "Service invoices: view" ON public.services_invoices FOR SELECT TO authenticated
    USING (public.fc_services_invoices_can_read(provider_company_id));

-- Nome do prestador na lista (embed materials_suppliers).
DROP POLICY IF EXISTS "Suppliers: view" ON public.materials_suppliers;
CREATE POLICY "Suppliers: view" ON public.materials_suppliers FOR SELECT TO authenticated
    USING (public.fc_suppliers_can(provider_company_id, supplier_type, 'view')
           OR (supplier_type IN ('service', 'both')
               AND public.fc_services_invoices_can_read(provider_company_id)));

COMMIT;
