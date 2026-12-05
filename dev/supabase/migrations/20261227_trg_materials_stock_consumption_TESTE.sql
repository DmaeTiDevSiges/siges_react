-- Teste da 20261227 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK". (Sequências podem avançar; é inofensivo.)
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_emp bigint; v_wh integer; v_forn bigint; v_base bigint;
    v_ova bigint; v_ov bigint; v_asset bigint;
    v_l1 bigint; v_l2 bigint; v_l3 bigint; v_oid uuid := gen_random_uuid();
    r record; v_txt text; v_negado boolean;
BEGIN
    SELECT uuid INTO v_uuid FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);
    SELECT a.id, a.ov_id, a.asset_id INTO v_ova, v_ov, v_asset
      FROM public.orders_visits_assets a JOIN public.orders_visits v ON v.id = a.ov_id
     WHERE NOT COALESCE(a.is_deleted, false) AND NOT COALESCE(v.is_deleted, false)
       AND NOT COALESCE(v.ov_is_filed, false) AND COALESCE(v.ov_costs_status, '') <> 'approved'
     ORDER BY a.id DESC LIMIT 1;
    IF v_uuid IS NULL OR v_ova IS NULL THEN RAISE EXCEPTION 'TESTE falhou: precisa de super admin e visita aberta com ativo'; END IF;

    INSERT INTO public.cfg_companies (code, description) VALUES ('TST-PEPS', 'Teste PEPS') RETURNING id INTO v_emp;
    SELECT max(id) INTO v_base FROM public.materials;
    INSERT INTO public.materials (id, code, description, provider_company_id, price_unit)
    SELECT v_base + n, 'TST-PEPS-' || n, 'Material teste ' || n, v_emp, 12 FROM generate_series(1, 5) n;
    SELECT COALESCE(max(id), 0) + 1 INTO v_wh FROM public.warehouses;
    INSERT INTO public.warehouses (id, code, description, company_id) VALUES (v_wh, 'TST-P', 'Almox teste', v_emp);
    INSERT INTO public.materials_suppliers (provider_company_id, name) VALUES (v_emp, 'Fornecedor teste') RETURNING id INTO v_forn;

    CREATE TEMP TABLE t_notas (numero text, material bigint, qtd numeric, preco numeric, emissao date) ON COMMIT DROP;
    INSERT INTO t_notas VALUES
        ('R1', v_base + 1, 10, 50, '2026-12-01'),
        ('A', v_base + 2, 10, 50, '2026-12-01'), ('B', v_base + 2, 10, 60, '2026-12-02'),
        ('P3', v_base + 3, 1, 50, '2026-12-01'), ('P4', v_base + 4, 1, 50, '2026-12-01');
    FOR r IN SELECT * FROM t_notas LOOP
        PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
            'supplier_id', v_forn, 'number', r.numero, 'issued_at', r.emissao, 'warehouse_id', v_wh,
            'items', jsonb_build_array(jsonb_build_object('material_id', r.material, 'quantity', r.qtd, 'unit_price', r.preco)))));
    END LOOP;

    -- 10 rolamentos: usa 2 (cobra 2) e depois 1.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_base + 1, 2, 12, 1, false) RETURNING id INTO v_l1;
    SELECT value_unit, value_total, stock_pending_qty INTO r FROM public.orders_visits_assets_materials WHERE id = v_l1;
    IF r.value_total <> 100 OR r.value_unit <> 50 OR r.stock_pending_qty <> 0 THEN RAISE EXCEPTION 'TESTE falhou: baixa simples %', r; END IF;
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_base + 1, 1, 12, 1, false) RETURNING id INTO v_l2;
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 1 AND quantity = 7;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo deveria ser 7'; END IF;

    -- Editar observação ou A/D não marca preço manual; alterar valor marca e se mantém.
    UPDATE public.orders_visits_assets_materials SET comments = 'x', discount = 0.9 WHERE id = v_l2;
    UPDATE public.orders_visits_assets_materials SET value_unit = value_unit, discount = 1 WHERE id = v_l2;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l2 AND NOT is_price_manual;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: marcou preço manual sem mudar o valor'; END IF;
    UPDATE public.orders_visits_assets_materials SET value_unit = 99 WHERE id = v_l2;
    UPDATE public.orders_visits_assets_materials SET amount = 2 WHERE id = v_l2;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l2 AND is_price_manual AND value_unit = 99 AND value_total = 198;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: preço manual não mantido'; END IF;

    -- Exclusão lógica e física devolvem o saldo.
    UPDATE public.orders_visits_assets_materials SET is_deleted = true WHERE id = v_l2;
    DELETE FROM public.orders_visits_assets_materials WHERE id = v_l1;
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 1 AND quantity = 10;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo não devolvido'; END IF;

    -- Duas notas: 9 usados da A; mais 3 = 1 x 50 + 2 x 60.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_base + 2, 9, 12, 1, false);
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_base + 2, 3, 12, 1, false) RETURNING id INTO v_l3;
    FOR r IN SELECT * FROM unnest(ARRAY[3, 5, 1, 3]) WITH ORDINALITY AS t(qtd, ordem) ORDER BY ordem LOOP
        UPDATE public.orders_visits_assets_materials SET amount = r.qtd WHERE id = v_l3;
    END LOOP;
    SELECT string_agg(q || 'x' || p, ',' ORDER BY p) INTO v_txt FROM (
        SELECT sum(quantity)::int AS q, unit_price::int AS p FROM public.orders_visits_assets_materials_lots
         WHERE ovam_id = v_l3 GROUP BY unit_price) s;
    IF v_txt IS DISTINCT FROM '1x50,2x60' THEN RAISE EXCEPTION 'TESTE falhou: apropriações %', v_txt; END IF;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l3 AND round(value_total, 2) = 170.00;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: total deveria ser 170'; END IF;
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 2 AND quantity = 8;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo deveria ser 8'; END IF;

    -- Falta de saldo vira pendência; nova nota atende e corrige o preço.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted, offline_uuid)
    VALUES (v_ov, v_ova, v_asset, v_base + 3, 4, 12, 1, false, v_oid) RETURNING id INTO v_l1;
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l1 AND stock_pending_qty = 3 AND value_unit = 50;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: pendência deveria ser 3'; END IF;
    v_negado := false;
    BEGIN
        INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted, offline_uuid)
        VALUES (v_ov, v_ova, v_asset, v_base + 3, 4, 12, 1, false, v_oid);
    EXCEPTION WHEN unique_violation THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: reenvio offline duplicou'; END IF;
    PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_forn, 'number', 'N3', 'issued_at', '2026-12-03', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_base + 3, 'quantity', 10, 'unit_price', 70)))));
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l1 AND stock_pending_qty = 0 AND value_unit = 65;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: pendência não atendida'; END IF;
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 3 AND quantity = 7;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo após pendência'; END IF;

    -- Sem nota (rascunho não conta) e empresa 1: nada muda.
    PERFORM public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_forn, 'number', 'RASC', 'issued_at', '2026-12-03', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_base + 5, 'quantity', 10, 'unit_price', 70))));
    INSERT INTO public.materials (id, code, description, provider_company_id) VALUES (v_base + 6, 'TST-PEPS-6', 'Empresa 1', 1);
    FOR r IN SELECT unnest(ARRAY[v_base + 5, v_base + 6]) AS material LOOP
        INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
        VALUES (v_ov, v_ova, v_asset, r.material, 2, 33, 1, false) RETURNING id INTO v_l2;
        PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l2 AND value_unit = 33 AND stock_pending_qty = 0 AND NOT stock_controlled;
        IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: material não controlado mudou'; END IF;
    END LOOP;

    -- Cancelar a OS devolve o estoque; reativar volta a baixar.
    UPDATE public.orders SET status_id = 7 WHERE id = (SELECT o_id FROM public.orders_visits WHERE id = v_ov);
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 2 AND quantity = 20;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: cancelamento da OS não devolveu o saldo'; END IF;
    UPDATE public.orders SET status_id = 5 WHERE id = (SELECT o_id FROM public.orders_visits WHERE id = v_ov);
    PERFORM 1 FROM public.warehouses_materials WHERE material_id = v_base + 2 AND quantity = 8;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: OS reativada não voltou a baixar'; END IF;

    -- Visita aprovada: a nota é vinculada, o valor cobrado não muda.
    INSERT INTO public.orders_visits_assets_materials (ov_id, ova_id, asset_id, material_id, amount, value_unit, discount, is_deleted)
    VALUES (v_ov, v_ova, v_asset, v_base + 4, 4, 12, 1, false) RETURNING id INTO v_l1;
    UPDATE public.orders_visits SET ov_costs_status = 'approved' WHERE id = v_ov;
    PERFORM public.fn_materials_invoice_finalize(public.fn_materials_invoice_save(NULL, jsonb_build_object(
        'supplier_id', v_forn, 'number', 'N4', 'issued_at', '2026-12-03', 'warehouse_id', v_wh,
        'items', jsonb_build_array(jsonb_build_object('material_id', v_base + 4, 'quantity', 10, 'unit_price', 70)))));
    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_l1 AND stock_pending_qty = 0 AND value_unit = 50;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: visita aprovada teve o valor alterado'; END IF;

    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;

-- Teste manual de concorrência (duas abas do SQL Editor, material controlado com saldo 1):
--   aba 1: BEGIN; INSERT de 1 unidade em um ativo; (não encerrar)
--   aba 2: BEGIN; INSERT de 1 unidade em outro ativo;  -> deve ficar esperando
--   aba 1: COMMIT;  aba 2 prossegue com pendência 1. Encerrar a aba 2 com ROLLBACK
--   e excluir o lançamento da aba 1.
