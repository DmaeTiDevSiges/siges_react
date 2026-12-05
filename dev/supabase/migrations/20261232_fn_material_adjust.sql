-- ==============================================================================
-- Migration: 20261232_fn_material_adjust.sql
-- Plano: docs/superpowers/plans/2026-12-05-ajuste-inventario.md (Task 2)
-- Aplicar logo após a 20261231. Idempotente.
-- Ajuste de inventário: saída, entrada e correção de preço do saldo restante.
-- Definitivo; não altera apropriações nem valores já cobrados.
-- Reverter: 20261232_fn_material_adjust_DOWN.sql
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.fn_material_adjust(p jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_type text := p ->> 'type';
    v_warehouse integer := (p ->> 'warehouse_id')::integer;
    v_material bigint := (p ->> 'material_id')::bigint;
    v_quantity numeric := (p ->> 'quantity')::numeric;
    v_price numeric := (p ->> 'unit_price')::numeric;
    v_item bigint := (p ->> 'invoice_item_id')::bigint;
    v_reason text := p ->> 'reason';
    v_justification text := btrim(COALESCE(p ->> 'justification', ''));
    v_company bigint; v_user bigint; v_id bigint; v_invoice bigint; v_new bigint; v_left numeric; v_take numeric;
    v_now timestamp := timezone('America/Sao_Paulo', now());
    -- v_src só existe quando há nota indicada: ler um campo dele sem isso é erro,
    -- mesmo dentro de um CASE ou de um OR. O preço antigo fica em variável própria.
    v_old_price numeric;
    v_src record; r record;
BEGIN
    IF v_type IS NULL OR v_type NOT IN ('out', 'in', 'price') OR v_warehouse IS NULL OR v_material IS NULL THEN
        RAISE EXCEPTION 'Ajuste inválido: informe tipo, almoxarifado e material.';
    END IF;
    IF v_reason IS NULL OR v_reason NOT IN ('loss', 'breakage', 'count', 'typo', 'supplier_return', 'other') OR v_justification = '' THEN
        RAISE EXCEPTION 'Informe o motivo e a justificativa do ajuste.';
    END IF;
    SELECT provider_company_id INTO v_company FROM public.materials WHERE id = v_material AND NOT COALESCE(is_deleted, false);
    IF v_company IS NULL OR NOT public.fc_materials_adjustments_can(v_company, 'create') THEN
        RAISE EXCEPTION 'Sem permissão para ajustar o estoque deste material.';
    END IF;
    IF NOT public.fc_stock_is_controlled(v_material) THEN
        RAISE EXCEPTION 'Ajuste vale só para material controlado por nota fiscal.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = v_warehouse AND NOT COALESCE(is_deleted, false)
                      AND (company_id IS NULL OR company_id = v_company)) THEN
        RAISE EXCEPTION 'Almoxarifado não pertence à empresa do material.';
    END IF;

    PERFORM public.fn_stock_lock(ARRAY[v_material]);
    SELECT id INTO v_user FROM public.users WHERE uuid = auth.uid();

    IF v_item IS NOT NULL THEN
        SELECT i.*, n.supplier_id, n.number, n.series, n.issued_at, n.is_opening
          INTO v_src
          FROM public.materials_invoices_items i
          JOIN public.materials_invoices n ON n.id = i.invoice_id
         WHERE i.id = v_item AND i.material_id = v_material AND n.warehouse_id = v_warehouse AND n.status = 'finalized'
           FOR UPDATE OF i;
        IF NOT FOUND THEN RAISE EXCEPTION 'Nota de origem não encontrada neste almoxarifado.'; END IF;
        v_old_price := v_src.unit_price;
    END IF;

    IF v_type = 'price' THEN
        IF v_item IS NULL THEN RAISE EXCEPTION 'Escolha uma nota com saldo para corrigir o preço.'; END IF;
        IF v_src.balance <= 0 THEN RAISE EXCEPTION 'Escolha uma nota com saldo para corrigir o preço.'; END IF;
        IF v_price IS NULL OR v_price <= 0 OR round(v_price, 4) = v_old_price THEN
            RAISE EXCEPTION 'Informe um preço novo, diferente do atual.';
        END IF;
        v_quantity := v_src.balance;
    ELSE
        IF COALESCE(v_quantity, 0) <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade maior que zero.'; END IF;
        -- Lote a zero cobraria R$ 0 nas visitas.
        IF v_type = 'in' AND COALESCE(v_price, 0) <= 0 THEN RAISE EXCEPTION 'Informe um valor unitário maior que zero.'; END IF;
    END IF;

    INSERT INTO public.materials_adjustments
        (provider_company_id, warehouse_id, material_id, type, reason, justification, quantity, old_price, new_price, source_item_id, created_user_id)
    VALUES (v_company, v_warehouse, v_material, v_type, v_reason, v_justification, v_quantity,
            CASE WHEN v_type = 'price' THEN v_old_price END,
            CASE WHEN v_type IN ('price', 'in') THEN v_price END, v_item, v_user)
    RETURNING id INTO v_id;

    IF v_type = 'out' THEN
        v_left := v_quantity;
        FOR r IN
            SELECT i.id, i.balance
              FROM public.materials_invoices_items i
              JOIN public.materials_invoices n ON n.id = i.invoice_id
             WHERE i.material_id = v_material AND n.warehouse_id = v_warehouse AND n.status = 'finalized'
               AND i.balance > 0 AND (v_item IS NULL OR i.id = v_item)
             ORDER BY COALESCE(i.fifo_opening, n.is_opening) DESC, COALESCE(i.fifo_date, n.issued_at),
                      COALESCE(i.fifo_id, i.id), i.id
               FOR UPDATE OF i
        LOOP
            EXIT WHEN v_left <= 0;
            v_take := LEAST(r.balance, v_left);
            UPDATE public.materials_invoices_items SET balance = balance - v_take WHERE id = r.id;
            INSERT INTO public.materials_adjustments_lots (adjustment_id, invoice_item_id, quantity) VALUES (v_id, r.id, -v_take);
            v_left := v_left - v_take;
        END LOOP;
        IF v_left > 0 THEN RAISE EXCEPTION 'Saldo insuficiente no almoxarifado.'; END IF;
        PERFORM public.fn_stock_sync(v_warehouse, v_material);
        RETURN v_id;
    END IF;

    -- Entrada e correção de preço criam um lote em uma nota de ajuste.
    IF v_item IS NULL THEN
        INSERT INTO public.materials_invoices
            (provider_company_id, number, issued_at, warehouse_id, status, is_adjustment, finalized_at, finalized_user_id, created_user_id)
        VALUES (v_company, 'AJUSTE', v_now::date, v_warehouse, 'finalized', true, v_now, v_user, v_user)
        RETURNING id INTO v_invoice;
        INSERT INTO public.materials_invoices_items (invoice_id, material_id, quantity, unit_price, balance)
        VALUES (v_invoice, v_material, v_quantity, v_price, v_quantity) RETURNING id INTO v_new;
    ELSE
        INSERT INTO public.materials_invoices
            (provider_company_id, supplier_id, number, series, issued_at, warehouse_id, status, is_adjustment, finalized_at, finalized_user_id, created_user_id)
        -- Saldo inicial não tem número: sem a marca, a origem apareceria como "NF" vazia.
        VALUES (v_company, v_src.supplier_id,
                CASE WHEN v_src.number IS NULL THEN 'SALDO INICIAL' ELSE v_src.number END,
                v_src.series, v_src.issued_at, v_warehouse, 'finalized', true, v_now, v_user, v_user)
        RETURNING id INTO v_invoice;
        -- Mesmo lugar da origem na fila PEPS.
        INSERT INTO public.materials_invoices_items (invoice_id, material_id, quantity, unit_price, balance, fifo_opening, fifo_date, fifo_id)
        VALUES (v_invoice, v_material, v_quantity, v_price, v_quantity,
                COALESCE(v_src.fifo_opening, v_src.is_opening), COALESCE(v_src.fifo_date, v_src.issued_at), COALESCE(v_src.fifo_id, v_src.id))
        RETURNING id INTO v_new;
    END IF;
    INSERT INTO public.materials_adjustments_lots (adjustment_id, invoice_item_id, quantity) VALUES (v_id, v_new, v_quantity);

    IF v_type = 'price' THEN
        UPDATE public.materials_invoices_items SET balance = 0, replaced_by_item_id = v_new WHERE id = v_item;
        INSERT INTO public.materials_adjustments_lots (adjustment_id, invoice_item_id, quantity) VALUES (v_id, v_item, -v_quantity);
        -- Catálogo só muda se o lote corrigido é o da nota mais recente.
        IF public.fc_stock_final_item(public.fc_stock_latest_item(v_material)) = v_new THEN
            UPDATE public.materials SET price_unit = v_price WHERE id = v_material;
        END IF;
    END IF;

    PERFORM public.fn_stock_sync(v_warehouse, v_material);
    PERFORM public.fn_stock_allocate_pending(v_material);
    RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.fn_material_adjust(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_material_adjust(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
