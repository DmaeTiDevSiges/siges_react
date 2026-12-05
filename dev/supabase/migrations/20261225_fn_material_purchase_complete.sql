-- ==============================================================================
-- Migration: 20261225_fn_material_purchase_complete.sql
-- Plano: docs/superpowers/plans/2026-12-04-controle-estoque-nf.md (Task 1)
-- Aplicar manualmente no SQL Editor ANTES de publicar o app. Idempotente.
--
-- Corrige a conclusão da compra com autorização:
--   • grava quantidade, valor e almoxarifado confirmados na janela;
--   • soma no almoxarifado escolhido, criando o saldo se não existir;
--   • custo médio ponderado do almoxarifado;
--   • aceita fração; tudo numa transação; só compra autorizada, uma vez.
--
-- Antes: conferir no banco vivo o que depende de warehouses_materials.quantity /
-- min_stock. A v_materials é recriada a partir da definição VIVA (com opções,
-- comentário e GRANTs). Se outra view depender dela, o DROP falha e nada muda.
-- Reverter: 20261225_fn_material_purchase_complete_DOWN.sql
-- ==============================================================================
BEGIN;

DO $$
DECLARE
    v_def text; v_comment text; v_options text; v_grants text[]; v_sql text;
BEGIN
    IF (SELECT data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'warehouses_materials'
           AND column_name = 'quantity') = 'numeric' THEN
        RETURN;
    END IF;

    SELECT pg_get_viewdef(c.oid), obj_description(c.oid, 'pg_class'), array_to_string(c.reloptions, ', ')
      INTO v_def, v_comment, v_options
      FROM pg_class c WHERE c.oid = 'public.v_materials'::regclass;

    SELECT array_agg(format('GRANT %s ON public.v_materials TO %s', a.privilege_type,
                            CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END))
      INTO v_grants
      FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) a
      LEFT JOIN pg_roles r ON r.oid = a.grantee
     WHERE c.oid = 'public.v_materials'::regclass AND a.grantee <> c.relowner;

    DROP VIEW public.v_materials;

    ALTER TABLE public.warehouses_materials
        ALTER COLUMN quantity TYPE numeric,
        ALTER COLUMN min_stock TYPE numeric;

    EXECUTE 'CREATE VIEW public.v_materials'
        || COALESCE(' WITH (' || v_options || ')', '')
        || ' AS ' || v_def;
    IF v_comment IS NOT NULL THEN
        EXECUTE format('COMMENT ON VIEW public.v_materials IS %L', v_comment);
    END IF;
    -- Os privilégios padrão do schema não podem ampliar o acesso da view recriada.
    REVOKE ALL ON public.v_materials FROM PUBLIC, anon, authenticated;
    FOREACH v_sql IN ARRAY COALESCE(v_grants, ARRAY[]::text[]) LOOP
        EXECUTE v_sql;
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.fn_material_purchase_complete(
    p_id bigint, p_warehouse_id integer, p_quantity numeric, p_unit_price numeric
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_purchase public.materials_purchases%ROWTYPE;
    v_now timestamp := timezone('America/Sao_Paulo', now());
    v_user bigint;
BEGIN
    -- Mesma regra do botão na tela.
    IF NOT (public.fc_has_route_permission('materials_purchases_complete', 'view')
            OR public.fc_has_route_permission('materials_purchases_authorizations', 'view')) THEN
        RAISE EXCEPTION 'Sem permissão para concluir compras.';
    END IF;
    IF COALESCE(p_quantity, 0) <= 0 OR COALESCE(p_unit_price, 0) <= 0 THEN
        RAISE EXCEPTION 'Informe quantidade e valor unitário maiores que zero.';
    END IF;

    SELECT * INTO v_purchase FROM public.materials_purchases
     WHERE id = p_id AND NOT COALESCE(is_deleted, false)
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra não encontrada.';
    END IF;
    IF v_purchase.status_id <> 2 THEN
        RAISE EXCEPTION 'Compra não está autorizada.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.warehouses
                    WHERE id = p_warehouse_id AND NOT COALESCE(is_deleted, false)) THEN
        RAISE EXCEPTION 'Almoxarifado não encontrado.';
    END IF;

    SELECT id INTO v_user FROM public.users WHERE uuid = auth.uid();

    UPDATE public.materials_purchases
       SET warehouse_id = p_warehouse_id,
           quantity = p_quantity,
           unit_price = p_unit_price,
           total_price = round(p_quantity * p_unit_price, 2),
           status_id = 3,
           concluded_at = v_now,
           updated_at = v_now
     WHERE id = p_id;

    INSERT INTO public.warehouses_materials AS wm
        (warehouse_id, material_id, quantity, min_stock, cost_avg, created_at, updated_at, updated_user_id, is_deleted)
    VALUES
        (p_warehouse_id, v_purchase.material_id, p_quantity, 0, p_unit_price, v_now, v_now, v_user, false)
    ON CONFLICT (warehouse_id, material_id) DO UPDATE
       -- Saldo excluído é reativado só com a entrada: o antigo não volta.
       SET quantity = CASE WHEN wm.is_deleted THEN 0 ELSE wm.quantity END + p_quantity,
           cost_avg = (CASE WHEN wm.is_deleted THEN 0 ELSE wm.quantity * wm.cost_avg END
                       + p_quantity * p_unit_price)
                      / (CASE WHEN wm.is_deleted THEN 0 ELSE wm.quantity END + p_quantity),
           is_deleted = false,
           deleted_at = NULL,
           deleted_user_id = NULL,
           updated_at = v_now,
           updated_user_id = v_user;

    UPDATE public.materials SET price_unit = p_unit_price WHERE id = v_purchase.material_id;
END $$;

REVOKE ALL ON FUNCTION public.fn_material_purchase_complete(bigint, integer, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_material_purchase_complete(bigint, integer, numeric, numeric) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
