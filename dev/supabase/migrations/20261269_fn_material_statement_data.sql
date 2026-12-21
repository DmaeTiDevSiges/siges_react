-- Extrato de material para usuários da empresa 1 (e super admin), inclusive de material de
-- outra empresa. A RLS de materials_invoices continua como está: abrir as notas listaria as
-- notas das outras empresas nas telas da empresa 1 (getMaterialInvoices não filtra empresa).
--
-- Devolve as linhas no formato dos selects de invoicesService (getMaterialLots,
-- getMaterialStatement) e adjustmentsService.getMaterialAdjustments, para reaproveitar o
-- mapeamento. Para quem não é da empresa 1 nem super admin, devolve NULL.
CREATE OR REPLACE FUNCTION public.fn_material_statement_data(p_material_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT jsonb_build_object(
        'lots', COALESCE((
            SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('invoice', jsonb_build_object(
                       'id', n.id, 'number', n.number, 'issued_at', n.issued_at, 'is_opening', n.is_opening,
                       'is_adjustment', n.is_adjustment, 'status', n.status, 'warehouse_id', n.warehouse_id,
                       'supplier', (SELECT jsonb_build_object('name', s.name) FROM public.materials_suppliers s WHERE s.id = n.supplier_id),
                       'warehouse', (SELECT jsonb_build_object('description', w.description) FROM public.warehouses w WHERE w.id = n.warehouse_id))))
              FROM public.materials_invoices_items i
              JOIN public.materials_invoices n ON n.id = i.invoice_id
             WHERE i.material_id = p_material_id AND n.status = 'finalized' AND i.balance > 0), '[]'::jsonb),
        'entries', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('quantity', i.quantity, 'unit_price', i.unit_price, 'invoice', jsonb_build_object(
                       'id', n.id, 'number', n.number, 'issued_at', n.issued_at, 'is_opening', n.is_opening,
                       'status', n.status, 'warehouse_id', n.warehouse_id)))
              FROM public.materials_invoices_items i
              JOIN public.materials_invoices n ON n.id = i.invoice_id
             WHERE i.material_id = p_material_id AND n.status = 'finalized' AND NOT n.is_adjustment), '[]'::jsonb),
        'uses', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('quantity', l.quantity, 'unit_price', l.unit_price, 'created_at', l.created_at,
                       'item', jsonb_build_object('material_id', i.material_id, 'invoice', jsonb_build_object(
                           'id', n.id, 'number', n.number, 'is_opening', n.is_opening, 'is_adjustment', n.is_adjustment,
                           'warehouse_id', n.warehouse_id)),
                       'launch', (SELECT jsonb_build_object('ov_id', m.ov_id, 'ova_id', m.ova_id)
                                    FROM public.orders_visits_assets_materials m WHERE m.id = l.ovam_id)))
              FROM public.orders_visits_assets_materials_lots l
              JOIN public.materials_invoices_items i ON i.id = l.invoice_item_id
              LEFT JOIN public.materials_invoices n ON n.id = i.invoice_id
             WHERE i.material_id = p_material_id), '[]'::jsonb),
        'adjustments', COALESCE((
            SELECT jsonb_agg(to_jsonb(a) || jsonb_build_object(
                       'source', (SELECT jsonb_build_object('invoice', jsonb_build_object(
                                         'id', n.id, 'number', n.number, 'is_opening', n.is_opening, 'is_adjustment', n.is_adjustment))
                                    FROM public.materials_invoices_items i
                                    JOIN public.materials_invoices n ON n.id = i.invoice_id
                                   WHERE i.id = a.source_item_id),
                       'user', (SELECT jsonb_build_object('name_short', u.name_short) FROM public.users u WHERE u.id = a.created_user_id))
                       ORDER BY a.created_at)
              FROM public.materials_adjustments a
             WHERE a.material_id = p_material_id), '[]'::jsonb))
     WHERE EXISTS (SELECT 1 FROM public.users u
                    WHERE u.uuid = auth.uid() AND (u.is_admin_super OR u.company_id = 1));
$$;
REVOKE ALL ON FUNCTION public.fn_material_statement_data(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_material_statement_data(bigint) TO authenticated;
