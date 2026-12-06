-- Teste do script de exclusão. NÃO grava nada: tudo é desfeito (ROLLBACK).
-- Sucesso = aviso "TESTE OK". Rodar em horário sem uso.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.excluir_fornecedor(p_supplier bigint)
RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE
    v_name text; v_notes bigint[]; v_items bigint[]; v_adj bigint[];
    v_materials bigint[]; v_warehouses integer[]; v_txt text;
    v_deleted integer := 0; v_reduced integer := 0; r record;
BEGIN
    SELECT name INTO v_name FROM public.materials_suppliers WHERE id = p_supplier;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fornecedor % não encontrado.', p_supplier; END IF;

    SELECT COALESCE(array_agg(id), '{}'), COALESCE(array_agg(DISTINCT warehouse_id), '{}')
      INTO v_notes, v_warehouses FROM public.materials_invoices WHERE supplier_id = p_supplier;
    SELECT COALESCE(array_agg(id), '{}'), COALESCE(array_agg(DISTINCT material_id), '{}')
      INTO v_items, v_materials FROM public.materials_invoices_items WHERE invoice_id = ANY (v_notes);
    PERFORM public.fn_stock_lock(v_materials);

    SELECT string_agg(DISTINCT v.id::text, ', ') INTO v_txt
      FROM public.orders_visits_assets_materials_lots l
      JOIN public.orders_visits_assets_materials m ON m.id = l.ovam_id
      JOIN public.orders_visits v ON v.id = m.ov_id
     WHERE l.invoice_item_id = ANY (v_items) AND COALESCE(v.ov_is_filed, false);
    IF v_txt IS NOT NULL THEN
        RAISE EXCEPTION 'BLOQUEADO: há consumo em visita arquivada (ids: %).', v_txt;
    END IF;

    SELECT COALESCE(array_agg(a.id), '{}') INTO v_adj FROM public.materials_adjustments a
     WHERE a.source_item_id = ANY (v_items)
        OR EXISTS (SELECT 1 FROM public.materials_adjustments_lots l
                    WHERE l.adjustment_id = a.id AND l.invoice_item_id = ANY (v_items));
    IF EXISTS (SELECT 1 FROM public.materials_adjustments a
                WHERE a.id = ANY (v_adj) AND a.source_item_id IS NOT NULL AND NOT a.source_item_id = ANY (v_items))
       OR EXISTS (SELECT 1 FROM public.materials_adjustments_lots l
                   WHERE l.adjustment_id = ANY (v_adj) AND NOT l.invoice_item_id = ANY (v_items))
       OR EXISTS (SELECT 1 FROM public.materials_invoices_items i
                   WHERE i.replaced_by_item_id IS NOT NULL
                     AND (i.id = ANY (v_items)) <> (i.replaced_by_item_id = ANY (v_items))) THEN
        RAISE EXCEPTION 'BLOQUEADO: há ajuste ou correção de preço que envolve também outro fornecedor.';
    END IF;

    -- Sem saldo, a baixa automática não volta a apropriar destes itens.
    UPDATE public.materials_invoices_items SET balance = 0 WHERE id = ANY (v_items);

    FOR r IN
        SELECT ovam_id, sum(quantity) AS qty FROM public.orders_visits_assets_materials_lots
         WHERE invoice_item_id = ANY (v_items) GROUP BY ovam_id ORDER BY ovam_id
    LOOP
        -- Primeiro a apropriação: o gatilho de devolução tiraria a mais recente, não a de teste.
        DELETE FROM public.orders_visits_assets_materials_lots
         WHERE ovam_id = r.ovam_id AND invoice_item_id = ANY (v_items);
        IF (SELECT COALESCE(amount, 0) FROM public.orders_visits_assets_materials WHERE id = r.ovam_id) <= r.qty THEN
            DELETE FROM public.orders_visits_assets_materials WHERE id = r.ovam_id;
            v_deleted := v_deleted + 1;
        ELSE
            UPDATE public.orders_visits_assets_materials SET amount = amount - r.qty WHERE id = r.ovam_id;
            v_reduced := v_reduced + 1;
        END IF;
    END LOOP;

    DELETE FROM public.materials_adjustments WHERE id = ANY (v_adj);

    -- Trava de nota finalizada: desligada só dentro desta transação.
    ALTER TABLE public.materials_invoices DISABLE TRIGGER trg_materials_invoices_lock_delete;
    DELETE FROM public.materials_invoices_items WHERE id = ANY (v_items);
    DELETE FROM public.materials_invoices WHERE id = ANY (v_notes);
    ALTER TABLE public.materials_invoices ENABLE TRIGGER trg_materials_invoices_lock_delete;
    DELETE FROM public.materials_suppliers WHERE id = p_supplier;

    PERFORM public.fn_stock_refresh(v_warehouses, v_materials);

    RETURN jsonb_build_object('fornecedor', v_name, 'notas', cardinality(v_notes), 'itens', cardinality(v_items),
        'ajustes', cardinality(v_adj), 'lancamentos_apagados', v_deleted, 'lancamentos_reduzidos', v_reduced);
END $f$;

DO $$
DECLARE
    v_uuid uuid; v_emp bigint; v_wh integer; v_f1 bigint; v_f2 bigint; v_mat bigint;
    v_ova bigint; v_ov bigint; v_asset bigint; v_a bigint; v_b bigint; v_blocked boolean := false;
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

    UPDATE public.orders_visits SET ov_is_filed = true WHERE id = v_ov;
    BEGIN
        PERFORM pg_temp.excluir_fornecedor(v_f1);
    EXCEPTION WHEN raise_exception THEN
        v_blocked := SQLERRM LIKE 'BLOQUEADO%';
    END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'TESTE falhou: visita arquivada deveria bloquear'; END IF;
    UPDATE public.orders_visits SET ov_is_filed = false WHERE id = v_ov;

    PERFORM pg_temp.excluir_fornecedor(v_f1);

    PERFORM 1 FROM public.orders_visits_assets_materials WHERE id = v_a;
    IF FOUND THEN RAISE EXCEPTION 'TESTE falhou: lançamento só de teste deveria sair'; END IF;
    SELECT amount, value_unit, stock_pending_qty INTO r FROM public.orders_visits_assets_materials WHERE id = v_b;
    IF r.amount <> 2 OR r.value_unit <> 60 OR r.stock_pending_qty <> 0 THEN RAISE EXCEPTION 'TESTE falhou: lançamento misto %', r; END IF;
    PERFORM 1 FROM public.warehouses_materials WHERE warehouse_id = v_wh AND material_id = v_mat AND quantity = 8;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: saldo deveria ser 8'; END IF;
    IF EXISTS (SELECT 1 FROM public.materials_suppliers WHERE id = v_f1)
       OR EXISTS (SELECT 1 FROM public.materials_invoices WHERE supplier_id = v_f1) THEN
        RAISE EXCEPTION 'TESTE falhou: fornecedor ou nota permaneceu';
    END IF;
    PERFORM 1 FROM pg_trigger WHERE tgname = 'trg_materials_invoices_lock_delete' AND tgenabled = 'O';
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: trava não foi religada'; END IF;

    RAISE NOTICE 'TESTE OK';
END $$;

ROLLBACK;
