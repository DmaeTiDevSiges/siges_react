-- Teste da 20261230. NÃO grava nada: tudo é desfeito. Sucesso = nenhum erro.
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_emp bigint; v_mat bigint; v_wh integer; v_forn bigint;
    v_final bigint; v_rasc bigint; v_nota jsonb; v_sql text; v_negado boolean;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);
    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-LK', 'Teste trava') RETURNING id INTO v_emp;
    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id) VALUES (v_mat, 'TST-LK-1', 'Material trava', v_emp);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-LK', 'Almox trava', v_emp);
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor trava') RETURNING id INTO v_forn;
    v_nota := jsonb_build_object('supplier_id', v_forn, 'number', '1', 'issued_at', '2026-12-05', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 10, 'unit_price', 5)));

    v_final := public.fn_materials_invoice_save(NULL, v_nota);
    PERFORM public.fn_materials_invoice_save(v_final, v_nota || '{"number":"2"}'::jsonb);  -- rascunho edita
    PERFORM public.fn_materials_invoice_finalize(v_final);
    v_rasc := public.fn_materials_invoice_save(NULL, v_nota || '{"number":"3"}'::jsonb);
    PERFORM public.fn_materials_invoice_cancel(v_rasc);                                      -- rascunho cancela

    FOREACH v_sql IN ARRAY ARRAY[
        format('SELECT public.fn_materials_invoice_save(%s, %L::jsonb)', v_final, v_nota),
        format('SELECT public.fn_materials_invoice_cancel(%s)', v_final),
        format('DELETE FROM public.materials_invoices WHERE id = %s', v_final)
    ] LOOP
        v_negado := false;
        BEGIN EXECUTE v_sql; EXCEPTION WHEN raise_exception THEN v_negado := true; END;
        IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou %', v_sql; END IF;
    END LOOP;

    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_mat AND quantity = 10;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo mudou'; END IF;
END $$;
ROLLBACK;
