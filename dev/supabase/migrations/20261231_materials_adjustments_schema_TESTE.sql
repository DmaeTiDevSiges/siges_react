-- Teste da 20261231. NÃO grava nada. Sucesso = nenhum erro.
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_ova bigint; v_ov bigint; v_asset bigint; v_emp bigint; v_mat bigint; v_wh integer; v_forn bigint;
    v_a bigint; v_b bigint; v_c bigint; v_inv bigint; v_l bigint; v_negado boolean;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);
    SELECT a.id, a.ov_id, a.asset_id INTO v_ova, v_ov, v_asset
      FROM public.orders_visits_assets a JOIN public.orders_visits v ON v.id = a.ov_id
      LEFT JOIN public.orders o ON o.id = v.o_id
     WHERE NOT COALESCE(a.is_deleted, false) AND NOT COALESCE(v.is_deleted, false) AND NOT COALESCE(v.is_canceled, false)
       AND NOT COALESCE(v.ov_is_filed, false) AND COALESCE(v.ov_costs_status, '') <> 'approved' AND o.status_id IS DISTINCT FROM 7
     ORDER BY a.id DESC LIMIT 1;
    IF v_uuid IS NULL OR v_ova IS NULL THEN RAISE EXCEPTION 'TESTE falhou: precisa de super admin e visita aberta com ativo'; END IF;

    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-AJ1', 'Teste ajuste 1') RETURNING id INTO v_emp;
    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id) VALUES (v_mat, 'TST-AJ1', 'Material ajuste', v_emp);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-AJ', 'Almox ajuste', v_emp);
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor ajuste') RETURNING id INTO v_forn;
    PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_forn, 'number', '1', 'issued_at', '2026-12-02', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 10, 'unit_price', 50)))));
    SELECT id INTO v_a FROM public.materials_invoices_items WHERE material_id = v_mat;
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 3, 1, 1, false) RETURNING id INTO v_l;

    -- Nota de ajuste repete fornecedor e número; cadeia A -> B -> C montada à mão.
    INSERT INTO public.materials_invoices (provider_company_id, supplier_id, number, issued_at, warehouse_id, status, is_adjustment)
    VALUES (v_emp, v_forn, '1', '2026-12-02', v_wh, 'finalized', true) RETURNING id INTO v_inv;
    INSERT INTO public.materials_invoices_items (invoice_id, material_id, quantity, unit_price, balance, fifo_date)
    VALUES (v_inv, v_mat, 1, 45, 0, '2026-12-01') RETURNING id INTO v_b;
    INSERT INTO public.materials_invoices_items (invoice_id, material_id, quantity, unit_price, balance, fifo_date)
    VALUES (v_inv, v_mat, 1, 40, 1, '2026-12-01') RETURNING id INTO v_c;
    UPDATE public.materials_invoices_items SET replaced_by_item_id = v_b WHERE id = v_a;
    UPDATE public.materials_invoices_items SET replaced_by_item_id = v_c WHERE id = v_b;

    -- fifo_date anterior é consumido primeiro.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 1, 1, 1, false);
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_c AND balance = 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: fila ignorou fifo_date'; END IF;

    -- Excluir o lançamento antigo devolve ao fim da cadeia.
    UPDATE public.orders_visits_assets_materials SET is_deleted = true WHERE id = v_l;
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_c AND quantity = 4 AND balance = 3;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: devolução não foi ao lote final'; END IF;
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_a AND quantity = 10 AND balance = 7;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: lote de origem mudou'; END IF;

    IF has_table_privilege('anon', 'public.materials_adjustments', 'SELECT') THEN
        RAISE EXCEPTION 'TESTE falhou: anon lê ajustes';
    END IF;
    -- A tela de login continua listando empresas.
    IF NOT has_column_privilege('anon', 'public.cfg_companies', 'purchase_flow', 'SELECT') THEN
        RAISE EXCEPTION 'TESTE falhou: login sem acesso';
    END IF;
END $$;
ROLLBACK;
