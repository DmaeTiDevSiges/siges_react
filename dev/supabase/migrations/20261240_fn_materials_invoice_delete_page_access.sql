-- ==============================================================================
-- Migration: 20261240_fn_materials_invoice_delete_page_access.sql
-- Excluir nota finalizada SEM USO passa a exigir só o acesso à página
-- ('materials_invoices', view), na própria empresa. Super admin segue igual.
-- Requer a 20261236 (dispensa a 20261239). Aplicar no SQL Editor. Idempotente.
-- Reverter: reaplicar a 20261239_fn_materials_invoice_delete_unused.sql
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.fn_materials_invoice_delete(p_id bigint, p_justification text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_invoice public.materials_invoices%ROWTYPE;
    v_user bigint; v_super boolean; v_items bigint[]; v_materials bigint[]; v_launches bigint[];
    v_txt text; v_id bigint;
BEGIN
    SELECT id, COALESCE(is_admin_super, false) INTO v_user, v_super FROM public.users WHERE uuid = auth.uid();
    IF v_user IS NULL THEN RAISE EXCEPTION 'Usuário não identificado.'; END IF;
    IF btrim(COALESCE(p_justification, '')) = '' THEN RAISE EXCEPTION 'Informe a justificativa.'; END IF;

    SELECT * INTO v_invoice FROM public.materials_invoices WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada.'; END IF;
    IF NOT public.fc_materials_invoices_can(v_invoice.provider_company_id, 'view') THEN
        RAISE EXCEPTION 'Sem permissão para excluir notas desta empresa.';
    END IF;
    IF v_invoice.status <> 'finalized' OR v_invoice.is_opening OR v_invoice.is_adjustment THEN
        RAISE EXCEPTION 'Esta nota não pode ser excluída.';
    END IF;

    SELECT COALESCE(array_agg(id), '{}'), COALESCE(array_agg(DISTINCT material_id), '{}')
      INTO v_items, v_materials FROM public.materials_invoices_items WHERE invoice_id = p_id;
    PERFORM public.fn_stock_lock(v_materials);

    IF EXISTS (SELECT 1 FROM public.materials_adjustments a WHERE a.source_item_id = ANY (v_items))
       OR EXISTS (SELECT 1 FROM public.materials_adjustments_lots l WHERE l.invoice_item_id = ANY (v_items))
       OR EXISTS (SELECT 1 FROM public.materials_invoices_items i
                   WHERE i.replaced_by_item_id = ANY (v_items)
                      OR (i.id = ANY (v_items) AND i.replaced_by_item_id IS NOT NULL)) THEN
        RAISE EXCEPTION 'Nota com ajuste de estoque não pode ser excluída.';
    END IF;

    -- Fora o super admin, só nota sem uso algum.
    IF NOT v_super AND (
           EXISTS (SELECT 1 FROM public.orders_visits_assets_materials_lots l WHERE l.invoice_item_id = ANY (v_items))
        OR EXISTS (SELECT 1 FROM public.materials_invoices_items i WHERE i.id = ANY (v_items) AND i.balance < i.quantity)) THEN
        RAISE EXCEPTION 'Nota com consumo só pode ser excluída pelo super administrador.';
    END IF;

    -- Trava as visitas: a aprovação não pode acontecer no meio da exclusão.
    PERFORM 1 FROM public.orders_visits v
      WHERE v.id IN (SELECT m.ov_id FROM public.orders_visits_assets_materials m
                       JOIN public.orders_visits_assets_materials_lots l ON l.ovam_id = m.id
                      WHERE l.invoice_item_id = ANY (v_items))
      FOR UPDATE;
    SELECT string_agg(DISTINCT v.id::text, ', ') INTO v_txt
      FROM public.orders_visits_assets_materials_lots l
      JOIN public.orders_visits_assets_materials m ON m.id = l.ovam_id
      JOIN public.orders_visits v ON v.id = m.ov_id
     WHERE l.invoice_item_id = ANY (v_items)
       AND (COALESCE(v.ov_is_filed, false) OR v.ov_costs_status = 'approved');
    IF v_txt IS NOT NULL THEN
        RAISE EXCEPTION 'Há consumo em visita com custos aprovados ou arquivada (ids: %).', v_txt;
    END IF;

    SELECT COALESCE(array_agg(DISTINCT ovam_id), '{}') INTO v_launches
      FROM public.orders_visits_assets_materials_lots WHERE invoice_item_id = ANY (v_items);

    INSERT INTO public.materials_invoices_deletions
        (invoice_id, provider_company_id, invoice, items, consumptions, justification, deleted_user_id)
    VALUES (p_id, v_invoice.provider_company_id, to_jsonb(v_invoice),
        COALESCE((SELECT jsonb_agg(to_jsonb(i)) FROM public.materials_invoices_items i WHERE i.invoice_id = p_id), '[]'),
        COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM public.orders_visits_assets_materials_lots l
                   WHERE l.invoice_item_id = ANY (v_items)), '[]'),
        btrim(p_justification), v_user);

    DELETE FROM public.orders_visits_assets_materials_lots WHERE invoice_item_id = ANY (v_items);
    DELETE FROM public.materials_invoices_items WHERE id = ANY (v_items);
    PERFORM set_config('siges.invoice_delete', p_id::text, true);
    DELETE FROM public.materials_invoices WHERE id = p_id;
    PERFORM set_config('siges.invoice_delete', '', true);

    -- Refaz a baixa com o saldo das outras notas; o que faltar fica pendente.
    FOREACH v_id IN ARRAY v_launches LOOP
        PERFORM public.fn_stock_apply(v_id);
    END LOOP;
    PERFORM public.fn_stock_refresh(ARRAY[v_invoice.warehouse_id], v_materials);
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
