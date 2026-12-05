-- Teste da 20261225 (rodar DEPOIS de aplicar). NÃO grava nada: tudo é desfeito.
-- Sucesso = aviso "TESTE OK".
BEGIN;
DO $$
DECLARE
    v_uuid uuid; v_user bigint; v_mat bigint; v_a integer; v_b integer;
    v_compra bigint; v_pendente bigint; v_nova bigint;
    r record; v_negado boolean;
BEGIN
    SELECT uuid, id INTO v_uuid, v_user FROM public.users WHERE is_admin_super AND uuid IS NOT NULL LIMIT 1;
    SELECT id INTO v_mat FROM public.materials WHERE NOT COALESCE(is_deleted, false) ORDER BY id LIMIT 1;
    SELECT id INTO v_a FROM public.warehouses WHERE NOT COALESCE(is_deleted, false) ORDER BY id LIMIT 1;
    SELECT id INTO v_b FROM public.warehouses WHERE NOT COALESCE(is_deleted, false) AND id <> v_a ORDER BY id LIMIT 1;
    IF v_uuid IS NULL OR v_mat IS NULL OR v_b IS NULL THEN
        RAISE EXCEPTION 'TESTE falhou: precisa de super admin, um material e dois almoxarifados';
    END IF;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uuid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_uuid::text, true);

    DELETE FROM public.warehouses_materials WHERE material_id = v_mat;
    INSERT INTO public.warehouses_materials (warehouse_id, material_id, quantity, cost_avg)
    VALUES (v_a, v_mat, 3, 10), (v_b, v_mat, 10, 40);

    INSERT INTO public.materials_purchases (material_id, purchase_type_id, quantity, unit_price, total_price, justification, status_id, requester_user_id, warehouse_id)
    VALUES (v_mat, 1, 10, 50, 500, 'teste', 2, v_user, v_b) RETURNING id INTO v_compra;

    -- Concluída com 8 a 55 no B: soma no B, média ponderada, A intacto.
    PERFORM public.fn_material_purchase_complete(v_compra, v_b, 8, 55);
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_b AND material_id = v_mat;
    IF r.quantity <> 18 OR round(r.cost_avg, 4) <> 46.6667 THEN RAISE EXCEPTION 'TESTE falhou: B = % a %', r.quantity, r.cost_avg; END IF;
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_a AND material_id = v_mat;
    IF r.quantity <> 3 OR r.cost_avg <> 10 THEN RAISE EXCEPTION 'TESTE falhou: A mudou'; END IF;
    SELECT quantity, unit_price, total_price, status_id INTO r FROM public.materials_purchases WHERE id = v_compra;
    IF r.quantity <> 8 OR r.unit_price <> 55 OR r.total_price <> 440 OR r.status_id <> 3 THEN RAISE EXCEPTION 'TESTE falhou: compra %', r; END IF;

    -- Segunda conclusão é recusada.
    v_negado := false;
    BEGIN PERFORM public.fn_material_purchase_complete(v_compra, v_b, 1, 1);
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: concluiu duas vezes'; END IF;

    -- Não autorizada é recusada.
    INSERT INTO public.materials_purchases (material_id, purchase_type_id, quantity, unit_price, total_price, justification, status_id, requester_user_id, warehouse_id)
    VALUES (v_mat, 1, 1, 1, 1, 'teste', 1, v_user, v_b) RETURNING id INTO v_pendente;
    v_negado := false;
    BEGIN PERFORM public.fn_material_purchase_complete(v_pendente, v_b, 1, 1);
    EXCEPTION WHEN raise_exception THEN v_negado := true; END;
    IF NOT v_negado THEN RAISE EXCEPTION 'TESTE falhou: concluiu sem autorização'; END IF;

    -- Sem linha de saldo: cria, aceitando fração.
    DELETE FROM public.warehouses_materials WHERE material_id = v_mat;
    INSERT INTO public.materials_purchases (material_id, purchase_type_id, quantity, unit_price, total_price, justification, status_id, requester_user_id, warehouse_id)
    VALUES (v_mat, 1, 3, 20, 60, 'teste', 2, v_user, v_a) RETURNING id INTO v_nova;
    PERFORM public.fn_material_purchase_complete(v_nova, v_a, 2.5, 20);
    SELECT quantity, cost_avg INTO r FROM public.warehouses_materials WHERE warehouse_id = v_a AND material_id = v_mat;
    IF r.quantity IS DISTINCT FROM 2.5 OR r.cost_avg <> 20 THEN RAISE EXCEPTION 'TESTE falhou: saldo novo %', r; END IF;

    PERFORM 1 FROM public.v_materials WHERE id = v_mat AND total_stock = 2.5;
    IF NOT FOUND THEN RAISE EXCEPTION 'TESTE falhou: v_materials não mostra a fração'; END IF;

    RAISE NOTICE 'TESTE OK';
END $$;
ROLLBACK;
