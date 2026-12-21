-- NF de origem de um material lançado, para leitura por quem vê a visita (o link da 20261267).
-- Só devolve nota que é origem de algum lançamento em visita; as demais seguem a RLS de
-- materials_invoices. Formato igual ao select de invoicesService.getMaterialInvoices, mais
-- final_balance: saldo do último lote da cadeia de correções de preço (fc_stock_final_item).
CREATE OR REPLACE FUNCTION public.fn_launch_invoice(p_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT to_jsonb(n) || jsonb_build_object(
               'supplier', (SELECT jsonb_build_object('name', s.name) FROM public.materials_suppliers s WHERE s.id = n.supplier_id),
               'warehouse', (SELECT jsonb_build_object('description', w.description) FROM public.warehouses w WHERE w.id = n.warehouse_id),
               'items', COALESCE((
                   SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object(
                              'material', (SELECT jsonb_build_object('code', m.code, 'description', m.description, 'unit', m.unit)
                                             FROM public.materials m WHERE m.id = i.material_id),
                              'adjustments', COALESCE((SELECT jsonb_agg(jsonb_build_object('adjustment_id', a.adjustment_id))
                                                         FROM public.materials_adjustments_lots a WHERE a.invoice_item_id = i.id), '[]'::jsonb),
                              'final_balance', CASE WHEN i.replaced_by_item_id IS NOT NULL THEN
                                  (SELECT f.balance FROM public.materials_invoices_items f
                                    WHERE f.id = public.fc_stock_final_item(i.replaced_by_item_id)) END
                          ) ORDER BY i.id)
                     FROM public.materials_invoices_items i WHERE i.invoice_id = n.id), '[]'::jsonb))
      FROM public.materials_invoices n
     WHERE auth.uid() IS NOT NULL AND n.id = p_id AND NOT n.is_adjustment
       AND EXISTS (SELECT 1 FROM public.orders_visits_assets_materials_lots l
                     JOIN public.materials_invoices_items i ON i.id = l.invoice_item_id
                    WHERE i.invoice_id = n.id);
$$;
REVOKE ALL ON FUNCTION public.fn_launch_invoice(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_launch_invoice(bigint) TO authenticated;
