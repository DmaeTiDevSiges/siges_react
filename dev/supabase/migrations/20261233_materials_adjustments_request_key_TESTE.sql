-- Teste da 20261233. NÃO grava nada. Sucesso = nenhum erro.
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

    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-RK2', 'Teste ajuste 2') RETURNING id INTO v_emp;
    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id)
    VALUES (v_mat, 'TST-RK2', 'Material ajuste', v_emp), (v_mat + 1, 'TST-RK3', 'Sem nota', v_emp), (v_mat + 2, 'TST-RK4', 'Empresa 1', 1);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    v_wh2 := v_wh + 1;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-RK2', 'Almox 1', v_emp), (v_wh2, 'TST-RK3', 'Almox 2', v_emp);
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

    v_base := v_base || jsonb_build_object('request_key', gen_random_uuid());

    -- Saída repetida com a mesma chave: um ajuste só, saldo baixado uma vez.
    v_novo := public.fn_material_adjust(v_base || '{"type":"out","quantity":2}');
    IF public.fn_material_adjust(v_base || '{"type":"out","quantity":2}') <> v_novo THEN
        RAISE EXCEPTION 'TESTE falhou: repetição devolveu outro ajuste'; END IF;
    PERFORM 1 FROM public.materials_invoices_items WHERE id = v_a AND balance = 5;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saída duplicada'; END IF;
    -- Mesma chave com outros dados: recusada.
    v_negado := false;
    BEGIN PERFORM public.fn_material_adjust(v_base || '{"type":"out","quantity":3}');
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: chave reaproveitada com outros dados'; END IF;

    -- Correção de preço repetida: não esbarra no saldo que ela mesma zerou.
    v_base := v_base || jsonb_build_object('request_key', gen_random_uuid(), 'type', 'price', 'unit_price', 45, 'invoice_item_id', v_b);
    v_novo := public.fn_material_adjust(v_base);
    IF public.fn_material_adjust(v_base) <> v_novo THEN RAISE EXCEPTION 'TESTE falhou: correção repetida'; END IF;

    -- Sem chave (app antigo): cada envio é um ajuste.
    v_base := (v_base - 'request_key' - 'invoice_item_id') || '{"type":"out","quantity":1}';
    v_a := public.fn_material_adjust(v_base);
    IF public.fn_material_adjust(v_base) = v_a THEN RAISE EXCEPTION 'TESTE falhou: envios sem chave'; END IF;
    IF (SELECT count(*) FROM public.materials_adjustments WHERE material_id = v_mat) <> 4 THEN
        RAISE EXCEPTION 'TESTE falhou: total de ajustes'; END IF;
END $$;
ROLLBACK;
