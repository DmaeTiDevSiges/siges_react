-- Conferência (SOMENTE LEITURA) antes de excluir um fornecedor de teste.
-- Informe o id na primeira linha do WITH. Para achar o id:
--   SELECT id, name, provider_company_id FROM public.materials_suppliers ORDER BY name;
WITH p AS (SELECT 0::bigint AS supplier_id),  -- <<< id do fornecedor
n AS (SELECT mi.* FROM public.materials_invoices mi JOIN p ON mi.supplier_id = p.supplier_id),
i AS (SELECT it.* FROM public.materials_invoices_items it JOIN n ON n.id = it.invoice_id),
l AS (SELECT lt.ovam_id, sum(lt.quantity) AS qty FROM public.orders_visits_assets_materials_lots lt
       WHERE lt.invoice_item_id IN (SELECT id FROM i) GROUP BY lt.ovam_id),
lc AS (SELECT l.qty, m.id, m.ov_id, m.asset_id, m.material_id, m.amount, v.ov_is_filed, v.ov_costs_status
         FROM l JOIN public.orders_visits_assets_materials m ON m.id = l.ovam_id
         JOIN public.orders_visits v ON v.id = m.ov_id),
a AS (SELECT aj.* FROM public.materials_adjustments aj
       WHERE aj.source_item_id IN (SELECT id FROM i)
          OR EXISTS (SELECT 1 FROM public.materials_adjustments_lots al
                      WHERE al.adjustment_id = aj.id AND al.invoice_item_id IN (SELECT id FROM i)))
SELECT secao, referencia, detalhe FROM (
    SELECT 0 AS ordem, 'FORNECEDOR' AS secao, s.id::text AS referencia, s.name::text AS detalhe
      FROM public.materials_suppliers s JOIN p ON s.id = p.supplier_id
    UNION ALL
    SELECT 1, 'BLOQUEIO: visita arquivada', 'visita ' || ov_id, 'lançamento ' || id
      FROM lc WHERE COALESCE(ov_is_filed, false)
    UNION ALL
    SELECT 1, 'BLOQUEIO: ajuste com outro fornecedor', 'ajuste ' || a.id, a.justification
      FROM a WHERE (a.source_item_id IS NOT NULL AND a.source_item_id NOT IN (SELECT id FROM i))
         OR EXISTS (SELECT 1 FROM public.materials_adjustments_lots al
                     WHERE al.adjustment_id = a.id AND al.invoice_item_id NOT IN (SELECT id FROM i))
    UNION ALL
    SELECT 1, 'BLOQUEIO: correção de preço com outro fornecedor', 'item ' || x.id, 'substituído por ' || x.replaced_by_item_id
      FROM public.materials_invoices_items x
     WHERE x.replaced_by_item_id IS NOT NULL
       AND (x.id IN (SELECT id FROM i)) <> (x.replaced_by_item_id IN (SELECT id FROM i))
    UNION ALL
    SELECT 2, 'Nota', 'nota ' || id, concat_ws(' | ', number, series, issued_at::text, status,
           CASE WHEN is_adjustment THEN 'ajuste' END, 'anexo: ' || file_path) FROM n
    UNION ALL
    SELECT 3, 'Item', 'item ' || i.id, concat_ws(' | ', m.description, 'qtd ' || i.quantity, 'saldo ' || i.balance, 'R$ ' || i.unit_price)
      FROM i JOIN public.materials m ON m.id = i.material_id
    UNION ALL
    SELECT 4, 'Ajuste', 'ajuste ' || id, concat_ws(' | ', type, 'qtd ' || quantity, justification) FROM a
    UNION ALL
    SELECT 5, CASE WHEN COALESCE(lc.amount, 0) <= lc.qty THEN 'Lançamento APAGADO' ELSE 'Lançamento REDUZIDO' END,
           'visita ' || lc.ov_id || ' / ativo ' || lc.asset_id,
           concat_ws(' | ', m.description, 'total ' || lc.amount, 'sai ' || lc.qty,
                     CASE WHEN lc.ov_costs_status = 'approved' THEN 'CUSTOS APROVADOS' END,
                     CASE WHEN lc.ov_costs_status = 'approved' AND lc.amount > lc.qty THEN 'valor unitário NÃO será recalculado' END)
      FROM lc JOIN public.materials m ON m.id = lc.material_id
    UNION ALL
    SELECT 6, 'Material sem outra nota: revisar preço', 'material ' || m.id, m.description || ' | preço atual ' || COALESCE(m.price_unit, 0)
      FROM public.materials m
     WHERE m.id IN (SELECT material_id FROM i)
       AND NOT EXISTS (SELECT 1 FROM public.materials_invoices_items x
                         JOIN public.materials_invoices xn ON xn.id = x.invoice_id
                        WHERE x.material_id = m.id AND xn.status = 'finalized' AND NOT xn.is_opening
                          AND NOT xn.is_adjustment AND x.id NOT IN (SELECT id FROM i))
) r ORDER BY ordem, referencia;
