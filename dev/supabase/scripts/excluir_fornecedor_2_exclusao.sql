-- Exclusão de fornecedor de TESTE com notas e apropriações. Uso manual no SQL Editor.
-- Spec: docs/superpowers/specs/2026-12-06-exclusao-fornecedor-teste-design.md
-- 1) Faça backup e rode a conferência (_1_).
-- 2) Informe o id abaixo e rode com v_confirmar = false (ENSAIO): termina em "erro"
--    com o resumo, e NADA é gravado.
-- 3) Troque para true e rode de novo para excluir de fato. Não há como desfazer.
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
    v_supplier  bigint  := 0;      -- <<< id do fornecedor
    v_confirmar boolean := false;  -- <<< true grava
    v_result jsonb;
BEGIN
    v_result := pg_temp.excluir_fornecedor(v_supplier);
    IF NOT v_confirmar THEN
        RAISE EXCEPTION 'ENSAIO, nada foi gravado. Resumo: %', v_result;
    END IF;
    RAISE NOTICE 'EXCLUÍDO: %', v_result;
END $$;

COMMIT;
