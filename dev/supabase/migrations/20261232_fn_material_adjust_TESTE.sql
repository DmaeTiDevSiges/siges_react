-- Teste da 20261232. NÃO grava nada. Sucesso = nenhum erro.
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_ova bigint; v_ov bigint; v_asset bigint; v_emp bigint; v_mat bigint; v_wh integer; v_wh2 integer; v_forn bigint;
    v_a bigint; v_b bigint; v_novo bigint; v_l1 bigint; v_l2 bigint; v_l3 bigint; v_base jsonb; r record; v_negado boolean;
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

    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-AJ2', 'Teste ajuste 2') RETURNING id INTO v_emp;
    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id)
    VALUES (v_mat, 'TST-AJ2', 'Material ajuste', v_emp), (v_mat + 1, 'TST-AJ3', 'Sem nota', v_emp), (v_mat + 2, 'TST-AJ4', 'Empresa 1', 1);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    v_wh2 := v_wh + 1;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-AJ2', 'Almox 1', v_emp), (v_wh2, 'TST-AJ3', 'Almox 2', v_emp);
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor ajuste') RETURNING id INTO v_forn;
    FOR r IN SELECT * FROM (VALUES ('A', '2026-12-01'::date, 10, 50, v_wh), ('B', '2026-12-02', 10, 60, v_wh), ('C', '2026-12-03', 5, 60, v_wh2)) t(num, em, q, p, wh) LOOP
        PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
            'supplier_id', v_forn, 'number', r.num, 'issued_at', r.em, 'warehouse_id', r.wh,
            'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', r.q, 'unit_price', r.p)))));
    END LOOP;
    SELECT i.id INTO v_a FROM public.materials_invoices_items i JOIN public.materials_invoices n ON n.id = i.invoice_id WHERE i.material_id = v_mat AND n.number = 'A';
    SELECT i.id INTO v_b FROM public.materials_invoices_items i JOIN public.materials_invoices n ON n.id = i.invoice_id WHERE i.material_id = v_mat AND n.number = 'B';
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 3, 1, 1, false) RETURNING id INTO v_l1;
    v_base := jsonb_build_object('warehouse_id', v_wh, 'material_id', v_mat, 'reason', 'count', 'justification', 'teste');

    -- Saída PEPS: sai da A. Maior que o saldo do almoxarifado (há saldo em outro): recusada.
    PERFORM public.fn_material_adjust(v_base || '{"type":"out","quantity":2}');
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_a AND balance = 5;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saída PEPS'; END IF;
    v_negado := false;
    BEGIN PERFORM public.fn_material_adjust(v_base || '{"type":"out","quantity":17}');
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: saída maior que o saldo'; END IF;
    PERFORM 1 FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat AND quantity = 15;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo mudou após recusa'; END IF;
    PERFORM public.fn_material_adjust(v_base || jsonb_build_object('type', 'out', 'quantity', 1, 'invoice_item_id', v_b));
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_b AND balance = 9;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saída da nota indicada'; END IF;

    -- Entrada ligada à A fica antes da B; sem nota, por último.
    PERFORM public.fn_material_adjust(v_base || jsonb_build_object('type', 'in', 'quantity', 2, 'unit_price', 50, 'invoice_item_id', v_a));
    PERFORM public.fn_material_adjust(v_base || '{"type":"in","quantity":1,"unit_price":70}');
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 7, 1, 1, false) RETURNING id INTO v_l2;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l2 AND value_unit = 50;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: entrada ligada não ocupou o lugar da A'; END IF;
    PERFORM 1 FROM public.materials WHERE id = v_mat AND price_unit = 60;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: ajuste mudou o catálogo'; END IF;

    -- Correção de preço da B (nota antiga no almox 1; a mais recente é a C): catálogo não muda.
    PERFORM public.fn_material_adjust(v_base || jsonb_build_object('type', 'price', 'unit_price', 45, 'invoice_item_id', v_b));
    SELECT replaced_by_item_id INTO v_novo FROM public.materials_invoices_items WHERE id = v_b;
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_novo AND balance = 9 AND unit_price = 45;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: correção de preço'; END IF;
    PERFORM 1 FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat AND quantity = 10;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: correção mudou o saldo'; END IF;
    PERFORM 1 FROM public.materials WHERE id = v_mat AND price_unit = 60;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: catálogo mudou por nota antiga'; END IF;
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 1, 1, 1, false) RETURNING id INTO v_l3;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l3 AND value_unit = 45;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: novo consumo sem o preço corrigido'; END IF;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l1 AND value_unit = 50;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: lançamento antigo mudou'; END IF;

    -- Correção da C (mais recente) muda o catálogo.
    SELECT i.id INTO v_novo FROM public.materials_invoices_items i JOIN public.materials_invoices n ON n.id = i.invoice_id WHERE i.material_id = v_mat AND n.number = 'C';
    PERFORM public.fn_material_adjust(v_base || jsonb_build_object('type', 'price', 'unit_price', 65, 'invoice_item_id', v_novo, 'warehouse_id', v_wh2));
    PERFORM 1 FROM public.materials WHERE id = v_mat AND price_unit = 65;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: catálogo não acompanhou a nota recente'; END IF;

    -- Pendência atendida por entrada.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 20, 1, 1, false) RETURNING id INTO v_l3;
    PERFORM public.fn_material_adjust(v_base || '{"type":"in","quantity":50,"unit_price":70}');
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l3 AND stock_pending_qty = 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: pendência não atendida'; END IF;

    -- Correção de preço de saldo inicial mantém a identificação.
    INSERT INTO public.materials (id, code, description, provider_company_id) VALUES (v_mat + 3, 'TST-AJ5', 'Com saldo antigo', v_emp);
    INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg) VALUES (v_wh, v_mat + 3, 4, 30);
    SELECT i.id INTO v_novo FROM public.materials_invoices_items i WHERE i.material_id = v_mat + 3;
    PERFORM public.fn_material_adjust(v_base || jsonb_build_object('type', 'price', 'unit_price', 35, 'invoice_item_id', v_novo, 'material_id', v_mat + 3));
    PERFORM 1 FROM public.materials_invoices_items i JOIN public.materials_invoices n ON n.id = i.invoice_id
      WHERE i.material_id = v_mat + 3 AND i.balance = 4 AND n.is_adjustment AND n.number = 'SALDO INICIAL';
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo inicial corrigido perdeu a identificação'; END IF;

    -- Recusas.
    FOR r IN SELECT * FROM (VALUES
        (v_base || '{"type":"out","quantity":1,"justification":"  "}'),
        (v_base || jsonb_build_object('type', 'out', 'quantity', 1, 'material_id', v_mat + 1)),
        (v_base || jsonb_build_object('type', 'out', 'quantity', 1, 'material_id', v_mat + 2)),
        (v_base || '{"type":"price","unit_price":1}'),
        (v_base || '{"type":"in","quantity":1,"unit_price":0}')) t(j) LOOP
        v_negado := false;
        BEGIN PERFORM public.fn_material_adjust(r.j); EXCEPTION WHEN raise_exception THEN v_negado := true; END;
        IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou %', r.j; END IF;
    END LOOP;
    PERFORM set_config('request.jwt.claims', '{}', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    v_negado := false;
    BEGIN PERFORM public.fn_material_adjust(v_base || '{"type":"out","quantity":1}'); EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: sem permissão'; END IF;
END $$;
ROLLBACK;
