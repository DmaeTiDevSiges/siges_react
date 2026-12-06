-- Teste da 20261236 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = termina sem erro (aviso "TESTE OK").
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_emp bigint; v_wh integer; v_f1 bigint; v_f2 bigint; v_mat bigint;
    v_ova bigint; v_ov bigint; v_asset bigint; v_a bigint; v_b bigint; v_blocked boolean := false; v_nota bigint;
    r record;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);
    SELECT a.id, a.ov_id, a.asset_id INTO v_ova, v_ov, v_asset
      FROM public.orders_visits_assets a JOIN public.orders_visits v ON v.id = a.ov_id
     WHERE NOT COALESCE(a.is_deleted, false) AND NOT COALESCE(v.is_deleted, false)
       AND NOT COALESCE(v.is_canceled, false)
       AND NOT COALESCE(v.ov_is_filed, false) AND COALESCE(v.ov_costs_status, '') <> 'approved'
     ORDER BY a.id DESC LIMIT 1;
    IF v_uuid IS NULL OR v_ova IS NULL THEN RAISE EXCEPTION 'TESTE falhou: precisa de super admin e visita aberta com ativo'; END IF;

    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-EXCL', 'Teste exclusão') RETURNING id INTO v_emp;
    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id, price_unit)
    VALUES (v_mat, 'TST-EXCL-1', 'Material teste exclusão', v_emp, 12);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-E', 'Almox teste', v_emp);
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor a excluir') RETURNING id INTO v_f1;
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor que fica') RETURNING id INTO v_f2;

    PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_f1, 'number', 'E1', 'issued_at', '2026-12-01', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 2, 'unit_price', 50)))));
    PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_f2, 'number', 'F1', 'issued_at', '2026-12-02', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 10, 'unit_price', 60)))));

    -- A usa só a nota a excluir; B mistura 1 dela com 2 da outra.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 1, 12, 1, false) RETURNING id INTO v_a;
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_mat, 3, 12, 1, false) RETURNING id INTO v_b;

    SELECT id INTO v_nota FROM public.materials_invoices WHERE supplier_id = v_f1;

    UPDATE public.orders_visits SET ov_costs_status = 'approved' WHERE id = v_ov;
    BEGIN
        PERFORM public.fn_materials_invoice_delete(v_nota, 'teste');
    EXCEPTION WHEN raise_exception THEN
        v_blocked := SQLERRM LIKE 'Há consumo%';
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'TESTE falhou: custos aprovados deveriam bloquear'; END IF;
    UPDATE public.orders_visits SET ov_costs_status = 'pending' WHERE id = v_ov;

    PERFORM public.fn_materials_invoice_delete(v_nota, 'teste');

    -- A (1 un.) e B (3 un.) continuam no ativo, agora com a nota que ficou.
    FOR r IN SELECT id, amount, value_unit, stock_pending_qty FROM public.orders_visits_assets_materials WHERE id IN (v_a, v_b) LOOP
        IF r.amount <> (CASE WHEN r.id = v_a THEN 1 ELSE 3 END) OR r.value_unit <> 60 OR r.stock_pending_qty <> 0 THEN
            RAISE EXCEPTION 'TESTE falhou: lançamento %', r;
        END IF;
    END LOOP;
    PERFORM 1 FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat AND quantity = 6;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo deveria ser 6'; END IF;
    PERFORM 1 FROM public.materials_invoices_deletions WHERE invoice_id = v_nota AND justification = 'teste';
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: exclusão não registrada'; END IF;

    -- A outra nota continua travada.
    v_blocked := false;
    BEGIN
        DELETE FROM public.materials_invoices WHERE supplier_id = v_f2;
    EXCEPTION WHEN raise_exception THEN v_blocked := true;
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'TESTE falhou: trava deveria continuar'; END IF;

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
