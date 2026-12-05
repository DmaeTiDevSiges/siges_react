-- Teste da 20261226 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_emp bigint; v_mat bigint; v_mat1 bigint; v_wh integer; v_wh1 integer;
    v_forn bigint; v_forn1 bigint; v_n1 bigint; v_n2 bigint; v_n3 bigint;
    v_nota jsonb; r record; v_negado boolean;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    IF v_uuid IS NULL THEN RAISE EXCEPTION 'TESTE falhou: precisa de um super admin'; END IF;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);

    PERFORM 1 FROM public.v_companies WHERE id = 1 AND purchase_flow = 'approval';
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: empresa 1 deveria ser approval'; END IF;

    -- A tela de login lê a view sem sessão.
    IF NOT has_column_privilege('anon', 'public.cfg_companies', 'purchase_flow', 'SELECT') THEN
        RAISE EXCEPTION 'TESTE falhou: login não consegue listar empresas';
    END IF;

    -- Cenário: empresa nova (nasce em compra direta).
    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-NF', 'Teste NF') RETURNING id INTO v_emp;
    PERFORM 1 FROM public.cfg_companies WHERE id = v_emp AND purchase_flow = 'direct';
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: empresa nova deveria ser direct'; END IF;

    SELECT max(id) + 1 INTO v_mat FROM public.materials;
    v_mat1 := v_mat + 1;
    INSERT INTO public.materials (id, code, description, provider_company_id)
    VALUES (v_mat, 'TST-NF-1', 'Rolamento teste', v_emp), (v_mat1, 'TST-NF-2', 'Material empresa 1', 1);
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    v_wh1 := v_wh + 1;
    INSERT INTO public.warehouses (id, code, description, company_id)
    VALUES (v_wh, 'TST-A', 'Almox teste', v_emp), (v_wh1, 'TST-B', 'Almox empresa 1', 1);
    INSERT INTO public.materials_suppliers (provider_company_id, document, name)
    VALUES (v_emp, '12345678000199', 'Fornecedor teste') RETURNING id INTO v_forn;
    INSERT INTO public.materials_suppliers (provider_company_id, name)
    VALUES (1, 'Fornecedor empresa 1') RETURNING id INTO v_forn1;

    v_nota := jsonb_build_object('supplier_id', v_forn, 'number', '123', 'series', '1', 'issued_at', '2026-12-01',
        'warehouse_id', v_wh, 'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 10, 'unit_price', 50)));

    -- Rascunho não mexe no estoque.
    v_n1 := public.fn_materials_invoice_save(NULL, v_nota);
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_mat AND quantity <> 0;
    IF FOUND THEN RAISE EXCEPTION 'TESTE falhou: rascunho alterou o saldo'; END IF;

    PERFORM public.fn_materials_invoice_finalize(v_n1);
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat;
    IF r.quantity IS DISTINCT FROM 10 OR r.cost_avg <> 50 THEN RAISE EXCEPTION 'TESTE falhou: após 1a nota %', r; END IF;

    v_n2 := public.fn_materials_invoice_save(NULL, v_nota || jsonb_build_object('number', '124', 'issued_at', '2026-12-02',
        'items', jsonb_build_array(jsonb_build_object('material_id', v_mat, 'quantity', 10, 'unit_price', 60))));
    PERFORM public.fn_materials_invoice_finalize(v_n2);
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat;
    IF r.quantity <> 20 OR r.cost_avg <> 55 THEN RAISE EXCEPTION 'TESTE falhou: após 2a nota %', r; END IF;
    PERFORM 1 FROM public.materials WHERE id = v_mat AND price_unit = 60;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: preço do catálogo'; END IF;

    v_negado := false;
    BEGIN PERFORM public.fn_materials_invoice_finalize(v_n1);
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: finalizou duas vezes'; END IF;

    v_negado := false;
    BEGIN PERFORM public.fn_materials_invoice_save(NULL, v_nota || '{"number":" 123 "}'::jsonb);
    EXCEPTION WHEN unique_violation THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou nota repetida'; END IF;

    PERFORM public.fn_materials_invoice_cancel(v_n1);
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat;
    IF r.quantity <> 10 OR r.cost_avg <> 60 THEN RAISE EXCEPTION 'TESTE falhou: após cancelar %', r; END IF;
    v_n3 := public.fn_materials_invoice_save(NULL, v_nota || '{"number":" 123 "}'::jsonb);

    -- Saldo controlado não aceita edição direta; empresa 1 continua aceitando.
    v_negado := false;
    BEGIN UPDATE public.warehouses_materials SET quantity = 99 WHERE warehouse_id = v_wh AND material_id = v_mat;
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: editou saldo controlado'; END IF;
    INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg) VALUES (v_wh1, v_mat1, 5, 1);
    UPDATE public.warehouses_materials SET quantity = 7 WHERE warehouse_id = v_wh1 AND material_id = v_mat1;
    PERFORM 1 FROM public.materials_invoices_items WHERE material_id = v_mat1;
    IF FOUND THEN RAISE EXCEPTION 'TESTE falhou: empresa 1 ganhou lote'; END IF;

    -- Inclusão manual de saldo em empresa direta vira lote inicial.
    INSERT INTO public.materials (id, code, description, provider_company_id) VALUES (v_mat1 + 1, 'TST-NF-3', 'Correia teste', v_emp);
    INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg) VALUES (v_wh, v_mat1 + 1, 4, 30);
    PERFORM 1 FROM public.materials_invoices_items i JOIN public.materials_invoices n ON n.id = i.invoice_id
      WHERE n.is_opening AND i.material_id = v_mat1 + 1 AND i.balance = 4 AND i.unit_price = 30;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo inicial não criado'; END IF;

    -- Mesma nota com zeros à esquerda, pontuação ou espaços internos é recusada.
    v_negado := false;
    BEGIN PERFORM public.fn_materials_invoice_save(NULL, v_nota || '{"number":"000.1 23"}'::jsonb);
    EXCEPTION WHEN unique_violation THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou nota repetida com outra grafia'; END IF;

    -- Material já controlado não recebe saldo digitado em outro almoxarifado.
    v_negado := false;
    BEGIN INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg) VALUES (v_wh1, v_mat, 100, 0);
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou saldo manual em material controlado'; END IF;

    -- Saldo antigo sem custo médio entra ao preço do catálogo, nunca a zero por omissão.
    INSERT INTO public.materials (id, code, description, provider_company_id, price_unit) VALUES (v_mat1 + 2, 'TST-NF-4', 'Sem custo', v_emp, 25);
    INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg) VALUES (v_wh, v_mat1 + 2, 4, 0);
    PERFORM 1 FROM public.materials_invoices_items WHERE material_id = v_mat1 + 2 AND unit_price = 25;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo inicial sem custo ficou a zero'; END IF;

    -- Fornecedor, material ou fluxo errados são recusados.
    FOR r IN SELECT * FROM (VALUES
        (v_nota || jsonb_build_object('number', '900', 'supplier_id', v_forn1)),
        (v_nota || jsonb_build_object('number', '901', 'items', jsonb_build_array(jsonb_build_object('material_id', v_mat1, 'quantity', 1, 'unit_price', 1)))),
        (jsonb_build_object('supplier_id', v_forn1, 'number', '902', 'issued_at', '2026-12-01', 'warehouse_id', v_wh1,
            'items', jsonb_build_array(jsonb_build_object('material_id', v_mat1, 'quantity', 1, 'unit_price', 1))))
    ) AS t(nota) LOOP
        v_negado := false;
        BEGIN PERFORM public.fn_materials_invoice_save(NULL, r.nota);
        EXCEPTION WHEN raise_exception THEN v_negado := true; END;
        IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: aceitou %', r.nota; END IF;
    END LOOP;

    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;
