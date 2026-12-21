-- Origem dos materiais lançados (NF, fornecedor, quantidade × preço) visível a todos
-- que veem a visita. Antes dependia da permissão de ver notas (RLS de materials_invoices).
-- A nota em si continua restrita: can_open diz se o usuário pode abri-la.
-- orders_visits_assets_materials é de acesso universal, então basta estar autenticado.
CREATE OR REPLACE FUNCTION public.fn_launch_origins(p_ovam_ids bigint[])
RETURNS TABLE (ovam_id bigint, quantity numeric, unit_price numeric, invoice_id bigint, number text,
               is_opening boolean, is_adjustment boolean, supplier_name text, can_open boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT l.ovam_id, l.quantity, l.unit_price, n.id, n.number, n.is_opening, n.is_adjustment, s.name,
           public.fc_materials_invoices_can(n.provider_company_id, 'view')
      FROM public.orders_visits_assets_materials_lots l
      JOIN public.materials_invoices_items i ON i.id = l.invoice_item_id
      JOIN public.materials_invoices n ON n.id = i.invoice_id
      LEFT JOIN public.materials_suppliers s ON s.id = n.supplier_id
     WHERE auth.uid() IS NOT NULL AND l.ovam_id = ANY (p_ovam_ids)
     ORDER BY l.id;
$$;
REVOKE ALL ON FUNCTION public.fn_launch_origins(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_launch_origins(bigint[]) TO authenticated;
